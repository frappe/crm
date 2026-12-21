import frappe
from frappe import _

from crm.api.setup.setup_draft import SetupDraft


@frappe.whitelist(methods=["GET"])
def get_setup_draft() -> dict:
	"""Return the describe-first setup draft, so a reload loses nothing.

	Keys: version (1), description, files (File URLs), follow_ups (question, choices, answer,
	skipped; at most 3) and parts: the drafted parts among brand, lead_channels, lead_sources,
	website_form, deal_stages, currency, team_invites and lead_owners, each as {values, guesses:
	the keys of values that are Flow's guesses, edited}. The full shape is on SetupDraft in
	crm/api/setup/setup_draft.py. Empty once setup is complete. Needs System Manager.
	"""
	frappe.only_for("System Manager")
	return SetupDraft.load().as_dict()


@frappe.whitelist(methods=["POST"])
def save_setup_draft(
	description: str | None = None,
	files: list[str] | None = None,
	follow_ups: list[dict] | None = None,
	parts: dict | None = None,
) -> dict:
	"""Save what is given into the setup draft; returns the whole draft.

	Writes only the draft, never a record: the parts are saved by their own APIs. The draft is
	checked whole and nothing is saved when any value does not fit. Fails once setup is complete.
	Needs System Manager.
	description: how the person sells, in their words; at most 10,000 characters.
	files: File URLs added to the description, at most 5; replaces the stored list.
	follow_ups: Flow's questions as {question, choices, answer, skipped}, at most 3; replaces the stored list.
	parts: {part: {values, guesses, edited}}; each part given replaces that part, null removes it.
	"""
	frappe.only_for("System Manager")
	if frappe.db.get_single_value("FCRM Settings", "setup_completed"):
		frappe.throw(_("Setup is already complete"))
	changes = {"description": description, "files": files, "follow_ups": follow_ups, "parts": parts}
	draft = SetupDraft.load(for_update=True).merge(
		{key: value for key, value in changes.items() if value is not None}
	)
	draft.save()
	return draft.as_dict()
