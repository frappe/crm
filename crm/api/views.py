import frappe

from crm.fcrm.doctype.crm_view_settings.crm_view_settings import get_visibility_filters


@frappe.whitelist()
def get_views(doctype: str):
	query = frappe.qb.get_query(
		"CRM View Settings",
		fields=["*"],
		filters={"dt": doctype} if doctype else None,
		or_filters=get_visibility_filters(frappe.session.user),
	)
	return query.run(as_dict=True)
