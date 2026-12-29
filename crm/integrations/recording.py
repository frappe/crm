import ipaddress
import re
import socket
import threading
from contextlib import suppress
from urllib.parse import urlparse, urlunparse

import frappe
import requests
from frappe import _
from frappe.utils import cint
from werkzeug.http import parse_options_header
from werkzeug.wrappers import Response

# The recording's host is chosen by whoever set the URL, and each stream keeps a web worker busy
MAX_STREAM_SECONDS = 5 * 60
MAX_STREAM_BYTES = 300 * 1024 * 1024
MAX_STREAMS_PER_USER = 5


def stream_recording(call_log_name: str) -> Response:
	"""Stream a call log's recording from its provider, so it plays in the browser.

	Authenticates with the provider when the URL is one of its recordings.
	Forwards the browser's Range request to the provider and passes the response back with
	Accept-Ranges/Content-Length set. Without range support the HTML <audio> element can't
	read the recording's duration (shows 0:00) or seek within it.
	"""
	if not call_log_name or not frappe.db.exists("CRM Call Log", call_log_name):
		frappe.throw(_("Call log not found"), frappe.DoesNotExistError)

	log = frappe.get_doc("CRM Call Log", call_log_name)
	log.check_permission("read")

	if not log.recording_url:
		frappe.throw(_("Recording URL not found"), frappe.DoesNotExistError)

	auth = None
	if _is_provider_recording(log.telephony_medium, log.recording_url):
		auth = _get_recording_credentials(log.telephony_medium)
	# forward the browser's Range header so the provider (Twilio/Exotel CDN) can return
	# just the requested bytes; falls back to the full file if it doesn't support ranges
	req_headers = {}
	range_header = frappe.get_request_header("Range")
	if range_header:
		req_headers["Range"] = range_header

	# stream instead of buffering the whole file: the provider's Content-Length reaches
	# the browser immediately so the <audio> element can show the duration right away,
	# rather than waiting for the entire recording to download server-side first
	slot, token = _take_stream_slot()
	deadline = _Deadline(MAX_STREAM_SECONDS)
	upstream = None

	def close():
		deadline.close()
		if upstream is not None:
			upstream.close()
			if session := getattr(upstream, "_pinned_session", None):
				session.close()
		if frappe.cache.get(slot) == token:  # nosemgrep: frappe-cache-breaks-multitenancy
			frappe.cache.delete(slot)

	try:
		upstream = _fetch_recording(log.recording_url, auth, req_headers, deadline)
		upstream.raise_for_status()
		if cint(upstream.headers.get("Content-Length")) > MAX_STREAM_BYTES:
			frappe.throw(_("The recording is too large to play"))
	except Exception:
		close()
		raise

	response = Response(_read_up_to(upstream, MAX_STREAM_BYTES), status=upstream.status_code)
	response.call_on_close(close)
	set_recording_type(response, upstream.headers.get("Content-Type") or "audio/mpeg")
	response.headers["Accept-Ranges"] = "bytes"
	for header in ("Content-Length", "Content-Range"):
		if upstream.headers.get(header):
			response.headers[header] = upstream.headers[header]
	return response


def _read_up_to(upstream: requests.Response, limit: int):
	size = 0
	for chunk in upstream.iter_content(chunk_size=64 * 1024):
		size += len(chunk)
		if size > limit:
			return
		yield chunk


def _take_stream_slot() -> tuple[str, bytes]:
	"""One of the user's streams: a cache key to delete when the stream ends, while it has this value."""
	token = frappe.generate_hash(length=10).encode()
	for number in range(MAX_STREAMS_PER_USER):
		key = frappe.cache.make_key(f"recording_stream:{frappe.session.user}:{number}")
		# nosemgrep: frappe-cache-breaks-multitenancy -- make_key adds the site
		if frappe.cache.set(key, token, nx=True, ex=MAX_STREAM_SECONDS + 60):
			return key, token
	frappe.throw(_("Too many recordings are open. Close one and try again."), frappe.TooManyRequestsError)


class _Deadline:
	"""Cuts the connections it watches after a fixed time. A socket timeout alone starts again with
	every byte, so a slow host could hold the request open for hours."""

	def __init__(self, seconds: int):
		self.sockets = []
		self.expired = False
		self.lock = threading.Lock()
		self.timer = threading.Timer(seconds, self.expire)
		self.timer.daemon = True
		self.timer.start()

	def watch(self, sock: socket.socket):
		# a copy: TLS takes the original socket over, and a shutdown of the copy ends both
		with self.lock:
			self.sockets.append(sock.dup())
		if self.expired:
			self.expire()

	def expire(self):
		self.expired = True
		with self.lock:
			for sock in self.sockets:
				with suppress(OSError):
					sock.shutdown(socket.SHUT_RDWR)

	def close(self):
		self.timer.cancel()
		with self.lock:
			for sock in self.sockets:
				sock.close()


PLAYABLE_TYPES = frozenset(
	{
		"audio/mpeg",
		"audio/wav",
		"audio/x-wav",
		"audio/mp4",
		"audio/ogg",
		"audio/webm",
		"video/mp4",
		"video/webm",
	}
)


def set_recording_type(response: Response, content_type: str):
	"""Serve a playable type inline. Anything else is a download, so the site never
	renders a page that the recording URL's host chose."""
	if mimetype := get_playable_type(content_type):
		response.content_type = mimetype
	else:
		response.content_type = "application/octet-stream"
		response.headers["Content-Disposition"] = "attachment"
	response.headers["X-Content-Type-Options"] = "nosniff"
	response.headers["Content-Security-Policy"] = "sandbox"


def get_playable_type(content_type: str) -> str | None:
	"""The bare media type when the audio player can play it, else None."""
	# repeated upstream headers arrive joined with commas
	if "," in content_type:
		return None
	mimetype = parse_options_header(content_type)[0].lower()
	return mimetype if mimetype in PLAYABLE_TYPES else None


def _get_recording_credentials(telephony_medium: str) -> tuple | None:
	"""Return (api_key, secret) for the given telephony medium, or None when the
	recording needs no auth.

	A manual/unrecognized medium (a recording added by hand) is fetched as-is, and
	a provider whose credentials aren't configured yet falls back to no auth rather
	than raising — so the proxy attempts the fetch and lets the provider decide,
	instead of 500-ing before the request is even made.
	"""
	if telephony_medium == "Twilio":
		s = frappe.get_single("CRM Twilio Settings")
		secret = s.get_password("api_secret", raise_exception=False)
		return (s.api_key, secret) if s.api_key and secret else None
	elif telephony_medium == "Exotel":
		s = frappe.get_single("CRM Exotel Settings")
		token = s.get_password("api_token", raise_exception=False)
		return (s.api_key, token) if s.api_key and token else None
	# manual or unrecognized medium: no provider auth to apply
	return None


# Users can edit the URL, and the credentials open the provider's whole API, so only a
# recording's own address gets them. Regional hosts have the region inside the name.
_PROVIDER_RECORDINGS = {
	"Twilio": re.compile(
		r"https://api(\.[a-z0-9-]+){0,2}\.twilio\.com"
		r"/2010-04-01/Accounts/AC\w+/Recordings/RE\w+(\.(mp3|wav))?",
		re.ASCII,
	),
	"Exotel": re.compile(
		r"https://recordings(\.[a-z0-9-]+){0,2}\.exotel\.(com|in)/([\w-]+/)*[\w-]+(\.[\w-]+)?",
		re.ASCII,
	),
}


def _is_provider_recording(telephony_medium: str, url: str) -> bool:
	"""Whether url is a recording on the telephony provider's own https host."""
	pattern = _PROVIDER_RECORDINGS.get(telephony_medium)
	return bool(pattern and pattern.fullmatch(url))


def _resolve_validated_ip(hostname: str, port: int) -> str:
	# Refuse any host that resolves to a non-public address (cloud metadata, localhost,
	# private/link-local ranges) and return a single validated IP to connect to. Returning
	# the exact resolved IP — rather than re-resolving at connect time — is what closes the
	# DNS-rebinding TOCTOU window.
	try:
		addrinfos = socket.getaddrinfo(hostname, port, proto=socket.IPPROTO_TCP)
	except socket.gaierror:
		frappe.throw(_("Invalid recording URL"), frappe.ValidationError)

	ips = [info[4][0] for info in addrinfos]
	if not ips:
		frappe.throw(_("Invalid recording URL"), frappe.ValidationError)

	for ip in ips:
		if not ipaddress.ip_address(ip).is_global:
			frappe.throw(_("Recording URL is not allowed"), frappe.ValidationError)

	return ips[0]


class _PinnedIPAdapter(requests.adapters.HTTPAdapter):
	# Connect to a pre-validated IP while keeping the original hostname for the Host header,
	# TLS SNI and certificate verification. The socket therefore reaches the exact IP that was
	# checked, so DNS can't be rebound to an internal address between check and connect.
	def __init__(self, pinned_ip: str, hostname: str, deadline: _Deadline, **kwargs):
		self._pinned_ip = pinned_ip
		self._hostname = hostname
		self._deadline = deadline
		super().__init__(**kwargs)

	def get_connection_with_tls_context(self, *args, **kwargs):
		pool = super().get_connection_with_tls_context(*args, **kwargs)
		deadline = self._deadline

		class WatchedConnection(pool.ConnectionCls):
			def _new_conn(self):
				sock = super()._new_conn()
				deadline.watch(sock)
				return sock

		pool.ConnectionCls = WatchedConnection
		return pool

	def send(self, request, **kwargs):
		parsed = urlparse(request.url)
		literal_ip = (
			f"[{self._pinned_ip}]" if ipaddress.ip_address(self._pinned_ip).version == 6 else self._pinned_ip
		)
		netloc = f"{literal_ip}:{parsed.port}" if parsed.port else literal_ip
		request.url = urlunparse(parsed._replace(netloc=netloc))
		host = f"[{parsed.hostname}]" if ":" in parsed.hostname else parsed.hostname
		request.headers["Host"] = f"{host}:{parsed.port}" if parsed.port else host
		if parsed.scheme == "https":
			self.poolmanager.connection_pool_kw["server_hostname"] = self._hostname
			self.poolmanager.connection_pool_kw["assert_hostname"] = self._hostname
		return super().send(request, **kwargs)


def _safe_get(url: str, auth, headers: dict, deadline: _Deadline):
	# TODO: this SSRF-safe fetch (host validation + IP pinning) will likely need to be shared
	# with domain enrichment; until that feature ships, this local helper is the interim workaround.
	parsed = urlparse(url)
	if parsed.scheme not in ("http", "https") or not parsed.hostname:
		frappe.throw(_("Invalid recording URL"), frappe.ValidationError)

	port = parsed.port or (443 if parsed.scheme == "https" else 80)
	pinned_ip = _resolve_validated_ip(parsed.hostname, port)

	session = requests.Session()
	session.mount(f"{parsed.scheme}://", _PinnedIPAdapter(pinned_ip, parsed.hostname, deadline))
	resp = session.get(url, auth=auth, headers=headers, stream=True, timeout=30, allow_redirects=False)
	return resp, session


def _fetch_recording(url: str, auth, headers: dict, deadline: _Deadline):
	# Follow redirects manually so every hop is validated and IP-pinned: a provider URL can
	# 302 to a signed CDN URL (legitimate), but without per-hop checks a redirect to an
	# internal address would bypass validation. Provider credentials are dropped after the
	# first hop so they aren't leaked to the redirect target.
	current_url = url
	current_auth = auth
	for _hop in range(5):
		resp, session = _safe_get(current_url, current_auth, headers, deadline)
		if resp.is_redirect and resp.headers.get("Location"):
			current_url = requests.compat.urljoin(current_url, resp.headers["Location"])
			current_auth = None
			resp.close()
			session.close()
			continue
		resp._pinned_session = session
		return resp

	frappe.throw(_("Too many redirects while fetching recording"), frappe.ValidationError)
