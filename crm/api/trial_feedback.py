import frappe
from frappe import _
from frappe.integrations.frappe_providers.cloud_settings import is_v2_site
from frappe.rate_limiter import rate_limit

from crm.integrations.trial_feedback import (
	clean_feedback,
	is_intake_enabled,
	queue_feedback,
	record_feedback,
	verify_team_token,
)


@frappe.whitelist(methods=["POST"])
def submit_trial_feedback(reasons: list[str] | None = None, note: str | None = None) -> None:
	"""Ask Frappe to get in touch about plans. Sent in the background; returns nothing."""
	frappe.only_for("System Manager")
	if not is_v2_site():
		frappe.throw(_("Only a Frappe Cloud trial can ask Frappe to get in touch."), frappe.PermissionError)
	queue_feedback(reasons or [], note or "")


# Guest, but only a Central-signed team token gets through, rate limited
@frappe.whitelist(allow_guest=True, methods=["POST"])  # nosemgrep: guest-whitelisted-method
@rate_limit(limit=10, seconds=60 * 60)
def receive_trial_feedback(
	token: str,
	email: str,
	full_name: str | None = None,
	reasons: list[str] | None = None,
	note: str | None = None,
) -> dict:
	"""Record a trial's request to be contacted. Returns `{"request": <Integration Request name>}`."""
	if not is_intake_enabled():
		raise frappe.PermissionError(_("This site does not take trial feedback."))
	feedback = clean_feedback(email, full_name, reasons, note)
	return {"request": record_feedback(verify_team_token(token), feedback)}
