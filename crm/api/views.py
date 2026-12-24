import frappe

from crm.fcrm.doctype.crm_view_settings.crm_view_settings import (
	get_default_view_name,
	get_visibility_filters,
)


@frappe.whitelist()
def get_views(doctype: str):
	"""Return the saved views the user can see, with the user's default view of each DocType.

	doctype: the DocType whose views to return; empty for every DocType.
	"""
	query = frappe.qb.get_query(
		"CRM View Settings",
		fields=["*"],
		filters={"dt": doctype} if doctype else None,
		or_filters=get_visibility_filters(frappe.session.user),
	)
	views = query.run(as_dict=True)
	defaults = {dt: get_default_view_name(dt) for dt in {view.dt for view in views if view.dt}}
	for view in views:
		view.is_default = int(str(view.name) == defaults.get(view.dt))
	return views
