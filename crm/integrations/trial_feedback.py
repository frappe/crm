"""A Frappe Cloud trial asks Frappe to get in touch about plans.

The trial site proves its team with a team identity token that Central signs. The receiving CRM
checks the token against Central's public keys and hands the feedback to a server script through
an Integration Request.
"""

import json
import re

import frappe
import jwt
import requests
from frappe import _
from frappe.utils import add_to_date, cstr, get_fullname, now_datetime, validate_email_address

CRM_URL = "https://crm.frappe.io"
RECEIVE_METHOD = "crm.api.trial_feedback.receive_trial_feedback"
TOKEN_METHOD = "central/central.api.pilot.get_team_identity_token"
SERVICE = "Frappe Cloud Trial Feedback"
TOKEN_SCOPE = "team-identity"
ALGORITHM = "EdDSA"
JWKS_CACHE_KEY = "crm:central_jwks"
JWKS_TTL = 60 * 60
REPLAY_TTL = 10 * 60
OUTBOX_SERVICE = "Trial Feedback to Frappe"
OUTBOX_HOURS = 24
RETRY_AFTER_MINUTES = 10
SUBMISSION_ID = re.compile(r"[a-z0-9]{20}")


def crm_url() -> str:
	"""`trial_feedback_crm_url` in site config points a test site elsewhere."""
	return (frappe.conf.get("trial_feedback_crm_url") or CRM_URL).rstrip("/")


def queue_feedback(reasons: list[str], note: str, contact_requested: bool) -> None:
	"""Save the feedback in the outbox first, so a lost job never loses it, then send it."""
	user = frappe.session.user
	feedback = {
		"submission_id": frappe.generate_hash(length=20),
		"email": frappe.db.get_value("User", user, "email") or user,
		"full_name": get_fullname(user),
		"reasons": reasons,
		"note": note,
		"contact_requested": bool(contact_requested),
	}
	request = frappe.get_doc(
		{
			"doctype": "Integration Request",
			"integration_request_service": OUTBOX_SERVICE,
			"request_id": feedback["submission_id"],
			"status": "Queued",
			"data": json.dumps(feedback, indent=1),
		}
	).insert(ignore_permissions=True)  # nosemgrep: frappe-ignore-permissions
	frappe.enqueue(
		"crm.integrations.trial_feedback.send_feedback",
		queue="short",
		enqueue_after_commit=True,
		request=request.name,
	)


def send_feedback(request: str) -> None:
	"""Deliver one queued submission. A failure stays Queued for the hourly retry."""
	data = frappe.db.get_value("Integration Request", {"name": request, "status": "Queued"}, "data")
	if data and deliver(json.loads(data)):
		frappe.db.set_value("Integration Request", request, "status", "Completed")


def retry_pending_feedback() -> None:
	"""Hourly: resend undelivered feedback, giving up on what is over a day old."""
	now = now_datetime()
	pending = frappe.get_all(
		"Integration Request",
		filters={
			"integration_request_service": OUTBOX_SERVICE,
			"status": "Queued",
			# Leaves the first send its own window
			"creation": ["<", add_to_date(now, minutes=-RETRY_AFTER_MINUTES)],
		},
		fields=["name", "data", "creation"],
	)
	for request in pending:
		if request.creation < add_to_date(now, hours=-OUTBOX_HOURS):
			frappe.db.set_value("Integration Request", request.name, "status", "Cancelled")
		elif deliver(json.loads(request.data)):
			frappe.db.set_value("Integration Request", request.name, "status", "Completed")


def deliver(feedback: dict) -> bool:
	"""True only when Frappe's CRM answered 200 with the request it recorded."""
	from frappe.integrations.frappe_providers.cloud_settings import PilotClient

	try:
		client = PilotClient()
		identity = client.post(client.site_path(TOKEN_METHOD), {"audience": crm_url()})
		response = requests.post(
			f"{crm_url()}/api/method/{RECEIVE_METHOD}",
			json={**feedback, "token": identity["token"]},
			timeout=15,
			allow_redirects=False,
		)
		if response.status_code != 200 or not (response.json().get("message") or {}).get("request"):
			raise ValueError(f"Unexpected answer {response.status_code} from {crm_url()}")
		return True
	except Exception:
		frappe.log_error(title="Could not send trial feedback to Frappe")
		return False


def is_intake_enabled() -> bool:
	conf = frappe.conf
	keys = ("trial_feedback_intake", "trial_feedback_audience", "central_issuer", "central_jwks_url")
	return all(conf.get(key) for key in keys)


def verify_team_token(token: str) -> dict:
	"""The claims of a team identity token that Central signed for this site, or PermissionError."""
	try:
		key = central_public_key(jwt.get_unverified_header(token).get("kid"))
		claims = jwt.decode(
			token,
			key,
			algorithms=[ALGORITHM],
			audience=frappe.conf.get("trial_feedback_audience"),
			issuer=frappe.conf.get("central_issuer"),
			options={"require": ["exp", "iat", "jti", "aud", "iss", "sub", "scope"]},
		)
	except jwt.PyJWTError:
		raise frappe.PermissionError(_("Invalid team identity token."))

	if claims["scope"] != TOKEN_SCOPE or not claim_once(claims["jti"]):
		raise frappe.PermissionError(_("Invalid team identity token."))
	return claims


def central_public_key(kid: str | None):
	jwk = next((key for key in central_keys() if kid and key.get("kid") == kid), None)
	if not jwk:
		raise jwt.InvalidTokenError("Unknown signing key")
	return jwt.PyJWK(jwk, algorithm=ALGORITHM).key


def central_keys() -> list[dict]:
	keys = frappe.cache.get_value(JWKS_CACHE_KEY)
	if keys is None:
		try:
			response = requests.get(frappe.conf.get("central_jwks_url"), timeout=10)
			response.raise_for_status()
			keys = response.json()["keys"]
		except (requests.RequestException, ValueError, KeyError):
			frappe.log_error(title="Could not read Central's public keys")
			raise jwt.InvalidTokenError("Central's public keys are unavailable")
		frappe.cache.set_value(JWKS_CACHE_KEY, keys, expires_in_sec=JWKS_TTL)
	return keys


def claim_once(jti: str) -> bool:
	"""False when this token was already used, so a captured request cannot be replayed."""
	key = f"crm:trial_feedback_jti:{jti}"
	with frappe.cache.lock(frappe.cache.make_key(f"{key}:lock"), timeout=5, blocking_timeout=5):
		if frappe.cache.get_value(key):
			return False
		frappe.cache.set_value(key, 1, expires_in_sec=REPLAY_TTL)
	return True


def clean_feedback(
	submission_id: str,
	email: str,
	full_name: str | None,
	reasons: list[str] | None,
	note: str | None,
	contact_requested: bool = False,
) -> dict:
	if not SUBMISSION_ID.fullmatch(cstr(submission_id)):
		frappe.throw(_("A valid submission ID is required."), frappe.ValidationError)
	if not validate_email_address(cstr(email).strip()):
		frappe.throw(_("A valid email is required."), frappe.ValidationError)
	if not isinstance(reasons or [], list):
		frappe.throw(_("Reasons must be a list."), frappe.ValidationError)

	return {
		"submission_id": submission_id,
		"email": cstr(email).strip(),
		"full_name": cstr(full_name).strip()[:140],
		"reasons": [cstr(reason).strip()[:200] for reason in (reasons or [])[:10]],
		"note": cstr(note).strip()[:2000],
		"contact_requested": bool(contact_requested),
	}


def record_feedback(claims: dict, feedback: dict) -> str:
	"""The Integration Request for this submission, recorded once however often it is sent."""
	request_id = f"{claims['sub']}:{feedback['submission_id']}"
	filters = {"integration_request_service": SERVICE, "request_id": request_id}
	if existing := frappe.db.get_value("Integration Request", filters):
		return existing

	data = {"team": claims["sub"], "team_name": claims.get("team_name"), "hosts": claims.get("hosts") or []}
	request = frappe.get_doc(
		{
			"doctype": "Integration Request",
			"integration_request_service": SERVICE,
			"request_id": request_id,
			"status": "Queued",
			"is_remote_request": 1,
			"data": json.dumps({**data, **feedback}, indent=1),
		}
	).insert(ignore_permissions=True)  # nosemgrep: frappe-ignore-permissions
	return request.name
