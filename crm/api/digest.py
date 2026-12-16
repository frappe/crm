import frappe

from crm.api.dashboard import digest, ui
from crm.api.deprecation import moved_to


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(ui.has_outgoing_email_account)
def has_outgoing_email_account() -> bool:
	return ui.has_outgoing_email_account()


def __getattr__(name: str):
	"""The digest lived in this module before; queued jobs and imports by the old path keep working."""
	return getattr(digest, name)
