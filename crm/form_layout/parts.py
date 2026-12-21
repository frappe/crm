"""Which parts a doctype's Customize dialog has beyond its own: one row layout per Table field."""

import json

import frappe

from crm.form_layout.app_layout import has_part
from crm.form_layout.design import get_layout_store, get_shipped
from crm.form_layout.fields import get_docfields
from crm.form_layout.store import STORED_TYPES, FormLayoutStore

# the parts whose placed tables get a row part
TABLE_PARTS = ("Details", "Quick Entry")


def get_parts(doctype: str, mode: str = "Customize") -> dict:
	"""The doctype's tables, and which of its own parts this site changed (none in Design: the app's
	file is the layout there); in Design also which app ships each part."""
	tables = get_tables(doctype, mode)
	changed = set()
	if mode != "Design":
		changed = get_changed_layouts(doctype, [table["doctype"] for table in tables])
	for table in tables:
		table["changed"] = (table["doctype"], "Grid Row") in changed
	own = [part for part in get_own_parts(doctype) if (doctype, part) in changed]
	parts = {"doctype": doctype, "tables": tables, "changed": own}
	if mode == "Design":
		add_shipped(doctype, parts)
	return parts


def add_shipped(doctype: str, parts: dict):
	"""Design: which app's layouts.json ships each part (its title), or None."""
	parts["shipped"] = {part: get_shipped(doctype, part) for part in get_own_parts(doctype)}
	for table in parts["tables"]:
		table["shipped"] = get_shipped(table["doctype"], "Grid Row")


def get_own_parts(doctype: str) -> list[str]:
	"""The doctype's own parts: every part but Grid Row (a child doctype's), and Inbox Panel only on a lead or a deal."""
	return [part for part in STORED_TYPES if part != "Grid Row" and has_part(doctype, part)]


def get_tables(doctype: str, mode: str = "Customize") -> list[dict]:
	"""Each Table field: its child doctype, the parts that place it, and the other doctypes that use the
	child doctype (a Grid Row layout is kept per child doctype, so they share it). In Design, the
	DocType's own Table fields and the app's layouts."""
	placed = {part: get_placed_fieldnames(doctype, part, mode) for part in TABLE_PARTS}
	return [
		{
			"fieldname": field.fieldname,
			"label": field.label or field.fieldname,
			"doctype": field.options,
			"placed_in": [part for part in TABLE_PARTS if field.fieldname in placed[part]],
			"used_by": get_other_parents(field.options, doctype),
		}
		for field in get_docfields(doctype, mode == "Design")
		if field.fieldtype == "Table" and field.options
	]


def get_changed_layouts(doctype: str, child_doctypes: list[str]) -> set[tuple[str, str]]:
	"""`(doctype, part)` of each layout this site changed: a saved one that is not the one CRM ships, so
	Reset would change it. One query for the doctype's parts and its tables' rows."""
	parts = {stored: part for part, stored in STORED_TYPES.items()}
	rows = frappe.get_all(
		"CRM Fields Layout",
		filters={"dt": ["in", [doctype, *child_doctypes]], "type": ["in", list(parts)]},
		fields=["dt", "type", "layout"],
	)
	changed = set()
	for row in rows:
		part = parts[row.type]
		is_own = (row.dt == doctype) != (part == "Grid Row")
		if is_own and row.layout and FormLayoutStore(row.dt, part).is_changed(json.loads(row.layout)):
			changed.add((row.dt, part))
	return changed


def get_placed_fieldnames(doctype: str, part: str, mode: str = "Customize") -> set[str]:
	sections = get_layout_store(doctype, part, mode).get_layout()["sections"]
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
