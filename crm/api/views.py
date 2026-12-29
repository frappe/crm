import frappe

from crm.api.generic_pages import check_doctype_opens
from crm.fcrm.doctype.crm_view_settings.crm_view_settings import (
	get_default_view_name,
	get_visibility_filters,
)


@frappe.whitelist()
def get_views(doctype: str):
	"""Return the saved views the user can see, with the user's default view of each DocType.

	Needs read on CRM View Settings and on the DocType; with none, views of DocTypes the user
	cannot read are left out.
	doctype: the DocType whose views to return; empty for every DocType.
	"""
	frappe.has_permission("CRM View Settings", "read", throw=True)
	if doctype:
		check_doctype_opens(doctype)
	query = frappe.qb.get_query(
		"CRM View Settings",
		fields=["*"],
		filters={"dt": doctype} if doctype else None,
		or_filters=get_visibility_filters(frappe.session.user),
	)
	views = query.run(as_dict=True)
	if not doctype:
		hidden = {dt for dt in {view.dt for view in views if view.dt} if not is_readable_doctype(dt)}
		views = [view for view in views if view.dt not in hidden]
	defaults = {dt: get_default_view_name(dt) for dt in {view.dt for view in views if view.dt}}
	for view in views:
		view.is_default = int(str(view.name) == defaults.get(view.dt))
	return views


def is_readable_doctype(doctype: str) -> bool:
	return bool(frappe.db.exists("DocType", doctype, cache=True)) and frappe.has_permission(doctype, "read")
