"""Feedback from a Frappe Cloud trial, sent by the framework's trial feedback sender.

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
from frappe.utils import cstr, validate_email_address

SERVICE = "Frappe Cloud Trial Feedback"
TOKEN_SCOPE = "team-identity"
ALGORITHM = "EdDSA"
JWKS_CACHE_KEY = "crm:central_jwks"
JWKS_TTL = 60 * 60
REPLAY_TTL = 10 * 60
SUBMISSION_ID = re.compile(r"[a-z0-9]{20}")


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
	app: str | None = None,
) -> dict:
	if not SUBMISSION_ID.fullmatch(cstr(submission_id)):
		frappe.throw(_("A valid submission ID is required."), frappe.ValidationError)
	if not validate_email_address(cstr(email).strip()):
		frappe.throw(_("A valid email is required."), frappe.ValidationError)
	if not isinstance(reasons or [], list):
		frappe.throw(_("Reasons must be a list."), frappe.ValidationError)

	return {
		"submission_id": submission_id,
		"app": cstr(app).strip()[:140],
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
