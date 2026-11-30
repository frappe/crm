import frappe
from frappe.model import no_value_fields, table_fields


def get_quick_entry_layout(doctype: str) -> list[dict]:
	"""Desk's Quick Entry fields in one column: required and allow_in_quick_entry fields.

	Read only, hidden and display-only fields (breaks, HTML, buttons) are left out. Empty when the doctype has no such field,
	so the caller falls back to every field.
	"""
	fields = [
		field.fieldname
		for field in frappe.get_meta(doctype).fields
		if (field.reqd or field.allow_in_quick_entry)
		and not field.read_only
		and not field.hidden
		and (field.fieldtype not in no_value_fields or field.fieldtype in table_fields)
	]
	if not fields:
		return []
	return [
		{
			"name": "quick_entry_tab",
			"sections": [
				{
					"name": "quick_entry_section",
					"columns": [{"name": "quick_entry_column", "fields": fields}],
				}
			],
		}
	]

