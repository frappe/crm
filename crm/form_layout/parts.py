"""Which parts a doctype's Customize dialog has beyond its own: one row layout per Table field."""

import frappe

from crm.form_layout.store import FormLayoutStore

# the parts whose placed tables get a row part
TABLE_PARTS = ("Details", "Quick Entry")


def get_tables(doctype: str) -> list[dict]:
	"""Each Table field: its child doctype, the parts that place it, and the other doctypes that use the
	child doctype (a Grid Row layout is kept per child doctype, so they share it)."""
	placed = {part: get_placed_fieldnames(doctype, part) for part in TABLE_PARTS}
	return [
		{
			"fieldname": field.fieldname,
			"label": field.label or field.fieldname,
			"doctype": field.options,
			"placed_in": [part for part in TABLE_PARTS if field.fieldname in placed[part]],
			"used_by": get_other_parents(field.options, doctype),
		}
		for field in frappe.get_meta(doctype).fields
		if field.fieldtype == "Table" and field.options
	]


def get_placed_fieldnames(doctype: str, part: str) -> set[str]:
	sections = FormLayoutStore(doctype, part).get_layout()["sections"]
	return {
		fieldname for section in sections for column in section["columns"] for fieldname in column["fields"]
	}


def get_other_parents(child_doctype: str, doctype: str) -> list[str]:
	"""CRM's DocTypes but `doctype` with a Table field of `child_doctype`, standard or custom: only CRM draws
	a Grid Row layout, so a shared child such as Dynamic Link does not list the rest of the site."""
	table = {"fieldtype": "Table", "options": child_doctype}
	parents = set(frappe.get_all("DocField", filters={**table, "parenttype": "DocType"}, pluck="parent"))
	parents |= set(frappe.get_all("Custom Field", filters=table, pluck="dt"))
	parents.discard(doctype)
	if not parents:
		return []
	crm_doctypes = frappe.get_all(
		"DocType",
		filters={"name": ["in", list(parents)], "module": ["in", frappe.get_module_list("crm")]},
		pluck="name",
	)
	return sorted(crm_doctypes)
