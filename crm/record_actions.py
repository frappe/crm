import frappe
from frappe import _
from frappe.model.workflow import get_workflow_name

# a status doctype holds a handful of statuses; the record page's picker reads as many
STATUS_LIMIT = 50


def get_actions(doctype: str, name: str) -> dict:
	"""What the palette needs to act on one record the user can read: see the API's docstring."""
	meta = frappe.get_meta(doctype)
	email_fields = _fieldnames(meta, "Email")
	phone_fields = _fieldnames(meta, "Phone")
	status_field = meta.get_field("status")
	fields = ["name", "_assign", *email_fields, *phone_fields]
	if status_field:
		fields.append("status")
	row = _get_readable_row(doctype, name, fields)
	can_write = frappe.has_permission(doctype, "write", row.name)
	can_email = frappe.has_permission(doctype, "email", row.name)
	return {
		"status": row.get("status"),
		"statuses": _get_statuses(meta, status_field) if can_write else [],
		"emails": _values(row, email_fields),
		"phones": _values(row, phone_fields),
		"_assign": frappe.parse_json(row.get("_assign") or "[]"),
		"can_write": bool(can_write),
		"can_email": bool(can_email),
	}


def _get_readable_row(doctype: str, name: str, fields: list[str]):
	rows = frappe.get_list(doctype, filters={"name": name}, fields=fields, limit_page_length=1)
	if not rows:
		frappe.throw(_("{0} {1} not found").format(_(doctype), name), frappe.DoesNotExistError)
	return rows[0]


def _fieldnames(meta, options: str) -> list[str]:
	return [
		field.fieldname for field in meta.fields if field.fieldtype == "Data" and field.options == options
	]


def _values(row, fieldnames: list[str]) -> dict[str, str]:
	return {fieldname: row[fieldname] for fieldname in fieldnames if row.get(fieldname)}


def _get_statuses(meta, field) -> list[dict]:
	"""The statuses the record page's picker offers: none for a workflow, a submittable doctype or a
	read-only status; a Select's options; a Link's records when that doctype colours them."""
	if not field or field.read_only or meta.is_submittable or get_workflow_name(meta.name):
		return []
	if field.fieldtype == "Select":
		return [{"name": option, "color": None} for option in (field.options or "").split("\n") if option]
	if field.fieldtype == "Link" and field.options:
		return _get_link_statuses(field.options)
	return []


def _get_link_statuses(status_doctype: str) -> list[dict]:
	status_meta = frappe.get_meta(status_doctype)
	if not status_meta.has_field("color"):
		return []
	order_by = "position asc" if status_meta.has_field("position") else "name asc"
	return frappe.get_list(
		status_doctype, fields=["name", "color"], order_by=order_by, limit_page_length=STATUS_LIMIT
	)
