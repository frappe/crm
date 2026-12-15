import frappe

from crm.api.deprecation import moved_to
from crm.api.search import ui


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(ui.search)
def search(
	query: str = "",
	recent_names: str | None = None,
	include_activity: bool = True,
	include_doctypes: bool = True,
) -> dict[str, list[dict]]:
	return ui.search(query, recent_names, include_activity, include_doctypes)
