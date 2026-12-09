"""A Frappe Cloud trial asks Frappe to get in touch about plans.

The trial site proves its team with a team identity token that Central signs. The receiving CRM
checks the token against Central's public keys and hands the feedback to a server script through
an Integration Request.
"""

import json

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


def crm_url() -> str:
	"""`trial_feedback_crm_url` in site config points a test site elsewhere."""
	return (frappe.conf.get("trial_feedback_crm_url") or CRM_URL).rstrip("/")


def queue_feedback(reasons: list[str], note: str, contact_requested: bool) -> None:
	user = frappe.session.user
	feedback = {
		"email": frappe.db.get_value("User", user, "email") or user,
		"full_name": get_fullname(user),
		"reasons": reasons,
		"note": note,
		"contact_requested": bool(contact_requested),
	}
	frappe.enqueue(
		"crm.integrations.trial_feedback.send_feedback",
		queue="short",
		enqueue_after_commit=True,
		feedback=feedback,
	)


def send_feedback(feedback: dict) -> None:
	"""Deliver the feedback, or keep it as a Queued Integration Request for the hourly retry."""
	if not deliver(feedback):
		frappe.get_doc(
			{
				"doctype": "Integration Request",
				"integration_request_service": OUTBOX_SERVICE,
				"status": "Queued",
				"data": json.dumps(feedback, indent=1),
			}
		).insert(ignore_permissions=True)  # nosemgrep: frappe-ignore-permissions


def retry_pending_feedback() -> None:
	"""Hourly: resend undelivered feedback, giving up on what is over a day old."""
	give_up_before = add_to_date(now_datetime(), hours=-OUTBOX_HOURS)
	pending = frappe.get_all(
		"Integration Request",
		filters={"integration_request_service": OUTBOX_SERVICE, "status": "Queued"},
		fields=["name", "data", "creation"],
	)
	for request in pending:
		if request.creation < give_up_before:
			status = "Cancelled"
		else:
			status = "Completed" if deliver(json.loads(request.data)) else "Queued"
		frappe.db.set_value("Integration Request", request.name, "status", status)


def deliver(feedback: dict) -> bool:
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
		response.raise_for_status()
		return True
	except Exception:
		frappe.log_error(title="Could not send trial feedback to Frappe")
		return False


def is_intake_enabled() -> bool:
	conf = frappe.conf
	return bool(
		conf.get("trial_feedback_intake") and conf.get("central_issuer") and conf.get("central_jwks_url")
	)


def verify_team_token(token: str) -> dict:
	"""The claims of a team identity token that Central signed for this site, or PermissionError."""
	try:
		key = central_public_key(jwt.get_unverified_header(token).get("kid"))
		claims = jwt.decode(
			token,
			key,
			algorithms=[ALGORITHM],
			audience=frappe.conf.get("trial_feedback_audience") or frappe.utils.get_url(),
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
	email: str,
	full_name: str | None,
	reasons: list[str] | None,
	note: str | None,
	contact_requested: bool = False,
) -> dict:
	if not validate_email_address(cstr(email).strip()):
		frappe.throw(_("A valid email is required."), frappe.ValidationError)
	if not isinstance(reasons or [], list):
		frappe.throw(_("Reasons must be a list."), frappe.ValidationError)

	return {
		"email": cstr(email).strip(),
		"full_name": cstr(full_name).strip()[:140],
		"reasons": [cstr(reason).strip()[:200] for reason in (reasons or [])[:10]],
		"note": cstr(note).strip()[:2000],
		"contact_requested": bool(contact_requested),
	}


def record_feedback(claims: dict, feedback: dict) -> str:
	data = {"team": claims["sub"], "team_name": claims.get("team_name"), "hosts": claims.get("hosts") or []}
	request = frappe.get_doc(
		{
			"doctype": "Integration Request",
			"integration_request_service": SERVICE,
			"request_id": claims["jti"],
			"status": "Queued",
			"is_remote_request": 1,
			"data": json.dumps({**data, **feedback}, indent=1),
		}
	).insert(ignore_permissions=True)  # nosemgrep: frappe-ignore-permissions
	return request.name
