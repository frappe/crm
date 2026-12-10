from collections.abc import Iterable

import frappe

STANDARD_USER_FIELDS = ("owner", "modified_by")
# CRM names a deal by its organization, else its lead's name (as notifications do), though
# CRM Deal does not show its title in Link fields
RECORD_TITLE_FIELDS = {"CRM Deal": ("organization", "lead_name")}


def get_link_titles(doctype: str, records: list[dict], only: Iterable[str] | None = None) -> dict[str, str]:
	"""Titles of the Link and Dynamic Link values in `records`, keyed "<linked doctype>::<name>".

	Only linked doctypes that set show_title_field_in_link, have a title field and that the
	user can read get titles, and CRM Deal (its organization, else its lead's name); a value
	with no title is left out. `only` limits the linked doctypes looked up.
	"""
	titles = {}
	for linked_doctype, names in get_link_names(doctype, records).items():
		title_fields = (only is None or linked_doctype in only) and get_link_title_fields(linked_doctype)
		if not title_fields:
			continue
		rows = frappe.get_list(
			linked_doctype,
			filters={"name": ("in", list(names))},
			fields=["name", *title_fields],
			limit_page_length=len(names),
		)
		for row in rows:
			if title := next((row.get(field) for field in title_fields if row.get(field)), None):
				titles[f"{linked_doctype}::{row.name}"] = title
	return titles


def get_link_names(doctype, records):
	"""The distinct values of each Link and Dynamic Link field in `records`, grouped by the doctype
	they link to.

	owner and modified_by count as Links to User, so they show the user's name, not the ID.
	"""
	meta = frappe.get_meta(doctype)
	links = [(field.fieldname, field.options) for field in meta.get_link_fields()]
	links += [(fieldname, "User") for fieldname in STANDARD_USER_FIELDS]
	names = {}
	for fieldname, linked_doctype in links:
		values = {record.get(fieldname) for record in records if record.get(fieldname)}
		if values and linked_doctype:
			names.setdefault(linked_doctype, set()).update(values)
	for field in meta.get_dynamic_link_fields():
		for record in records:
			linked_doctype, value = record.get(field.options), record.get(field.fieldname)
			if linked_doctype and value:
				names.setdefault(linked_doctype, set()).add(value)
	return names


def get_link_title_fields(doctype) -> tuple[str, ...] | None:
	"""The fields that give a linked record's title, first set wins; None when it gets no title."""
	if not frappe.db.exists("DocType", doctype, cache=True):
		return None
	if doctype in RECORD_TITLE_FIELDS:
		fields = RECORD_TITLE_FIELDS[doctype]
	else:
		meta = frappe.get_meta(doctype)
		title_field = (meta.title_field or "").strip()
		if not meta.show_title_field_in_link or title_field in ("", "name"):
			return None
		if not meta.get_field(title_field):
			return None
		fields = (title_field,)
	if not (frappe.has_permission(doctype, "select") or frappe.has_permission(doctype, "read")):
		return None
	return fields
