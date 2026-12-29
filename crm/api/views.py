import frappe

from crm.fcrm.doctype.crm_view_settings.crm_view_settings import (
	get_default_view_name,
	get_visible_views_query,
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
		frappe.has_permission(doctype, "read", throw=True)
	View = frappe.qb.DocType("CRM View Settings")
	query = get_visible_views_query(frappe.session.user).select("*")
	if doctype:
		query = query.where(View.dt == doctype)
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
