import inspect

import frappe
from frappe.utils import get_url

# Frappe added allow_header_override in v15.58
CAN_IGNORE_REQUEST_HOST = "allow_header_override" in inspect.signature(get_url).parameters


def get_site_url(path: str = "") -> str:
	"""Absolute URL of `path` on this site's own host: host_name, else the site name.

	The request's Host header is never used. Without host_name the scheme follows the
	request, so a site behind a TLS proxy keeps https links. An absolute `path` is returned
	as it is."""
	if path.startswith(("http://", "https://")):
		return path
	url = get_url_without_request_host(path)
	if url.startswith("http://") and not has_host_name() and is_https_request():
		url = "https://" + url.removeprefix("http://")
	return url


def get_url_without_request_host(path: str) -> str:
	if CAN_IGNORE_REQUEST_HOST:
		return get_url(path, allow_header_override=False)
	# older Frappe reads the host from frappe.local.request, so hide it for this call
	request = getattr(frappe.local, "request", None)
	frappe.local.request = None
	try:
		return get_url(path)
	finally:
		frappe.local.request = request


def has_host_name() -> bool:
	return bool(frappe.local.conf.host_name or frappe.local.conf.hostname)


def is_https_request() -> bool:
	request = getattr(frappe.local, "request", None)
	if not request:
		return False
	forwarded_proto = frappe.get_request_header("X-Forwarded-Proto", "").split(",")[0].strip()
	return forwarded_proto == "https" or request.scheme == "https"
