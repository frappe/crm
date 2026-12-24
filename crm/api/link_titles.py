import frappe

STANDARD_USER_FIELDS = ("owner", "modified_by")


def get_link_titles(doctype: str, records: list[dict]) -> dict[str, str]:
	"""Titles of the Link values in `records`, keyed "<linked doctype>::<name>".

	Only linked doctypes that set show_title_field_in_link, have a title field and that the
	user can read get titles; a value with no title is left out. A user always gets a full name,
	though Frappe 16's User does not set show_title_field_in_link.
	"""
	titles = {}
	for linked_doctype, names in get_link_names(doctype, records).items():
		title_field = get_link_title_field(linked_doctype)
		if not title_field:
			continue
		rows = frappe.get_list(
			linked_doctype,
			filters={"name": ("in", list(names))},
			fields=["name", title_field],
			limit_page_length=len(names),
		)
		for row in rows:
			if row.get(title_field):
				titles[f"{linked_doctype}::{row.name}"] = row.get(title_field)
	return titles


def get_link_names(doctype, records):
	"""The distinct values of each Link field in `records`, grouped by the doctype they link to.

	owner and modified_by count as Links to User, so they show the user's name, not the ID.
	"""
	links = [(field.fieldname, field.options) for field in frappe.get_meta(doctype).get_link_fields()]
	links += [(fieldname, "User") for fieldname in STANDARD_USER_FIELDS]
	names = {}
	for fieldname, linked_doctype in links:
		values = {record.get(fieldname) for record in records if record.get(fieldname)}
		if values and linked_doctype:
			names.setdefault(linked_doctype, set()).update(values)
	return names


def get_link_title_field(doctype) -> str | None:
	"""The field that gives a linked record's title, as Frappe's Link fields show it; None when it gets no title."""
	if not frappe.db.exists("DocType", doctype, cache=True):
		return None
	meta = frappe.get_meta(doctype)
	title_field = (meta.title_field or "").strip()
	shows_title = meta.show_title_field_in_link or doctype == "User"
	if not shows_title or title_field in ("", "name"):
		return None
	if not meta.get_field(title_field):
		return None
	if not (frappe.has_permission(doctype, "select") or frappe.has_permission(doctype, "read")):
		return None
	return title_field
