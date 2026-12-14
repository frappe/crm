import frappe

from crm.api.discovery import ui_only

SEARCH_LIMIT = 20


@frappe.whitelist(methods=["GET"])
@ui_only
@frappe.read_only()
def search_emails(txt: str = "") -> list[list]:
	"""Return up to 20 contacts with an email that match `txt`.

	For recipient pickers; only enabled contacts. Each row is [full_name, email_id, name], sorted by email_id.
	txt: text to find in the full name, the email or the name; empty lists the first 20.
	"""
	doctype = "Contact"
	meta = frappe.get_meta(doctype)
	filters = [[doctype, "email_id", "is", "set"]]
	if meta.get("fields", {"fieldname": "enabled", "fieldtype": "Check"}):
		filters.append([doctype, "enabled", "=", 1])
	if meta.get("fields", {"fieldname": "disabled", "fieldtype": "Check"}):
		filters.append([doctype, "disabled", "!=", 1])

	search_fields = ["full_name", "email_id", "name"]
	or_filters = [[doctype, field, "like", f"%{txt}%"] for field in search_fields] if txt else []

	return frappe.get_list(
		doctype,
		filters=filters,
		fields=search_fields,
		or_filters=or_filters,
		limit_start=0,
		limit_page_length=SEARCH_LIMIT,
		order_by="email_id, full_name, name",
		as_list=True,
		strict=False,
	)
