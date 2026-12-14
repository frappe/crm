import frappe

from crm.form_layout import fields as form_fields


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_link_targets(query: str = "", limit: int = 50) -> dict:
	"""Return the record types a new Link field can point to, CRM's own first.

	Returns targets ([{name, label, is_crm}], label without a "CRM " start) and has_more.
	query: text the DocType name contains.
	limit: the most targets to return, 200 at most.
	"""
	form_fields.check_can_change_fields()
	return form_fields.get_link_targets(query, min(int(limit), 200))
