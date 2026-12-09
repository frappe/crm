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
def submit_trial_feedback(
	reasons: list[str] | None = None, note: str | None = None, contact_requested: bool = False
) -> None:
	"""Send trial feedback to Frappe, retried until it lands. Returns nothing."""
	frappe.only_for("System Manager")
	if not is_v2_site():
		frappe.throw(_("Only a Frappe Cloud trial can send feedback to Frappe."), frappe.PermissionError)
	queue_feedback(reasons or [], note or "", contact_requested)


# Guest, but only a Central-signed team token gets through, rate limited
@frappe.whitelist(allow_guest=True, methods=["POST"])  # nosemgrep: guest-whitelisted-method
@rate_limit(limit=10, seconds=60 * 60)
def receive_trial_feedback(
	token: str,
	submission_id: str,
	email: str,
	full_name: str | None = None,
	reasons: list[str] | None = None,
	note: str | None = None,
	contact_requested: bool = False,
	app: str | None = None,
) -> dict:
	"""Record a trial's feedback once per submission. Returns `{"request": <Integration Request name>}`."""
	if not is_intake_enabled():
		raise frappe.PermissionError(_("This site does not take trial feedback."))
	feedback = clean_feedback(submission_id, email, full_name, reasons, note, contact_requested, app)
	return {"request": record_feedback(verify_team_token(token), feedback)}
