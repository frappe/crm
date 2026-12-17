import frappe

try:
	from frappe.desk.link_title import get_doc_link_titles
except ImportError:  # Frappe 15 and 16
	from frappe.desk.form.load import get_title_values_for_link_and_dynamic_link_fields

	get_doc_link_titles = None

STANDARD_USER_FIELDS = ("owner", "modified_by")


def get_link_titles(doctype: str, records: list[dict]) -> dict[str, str]:
	"""Titles of the Link and Dynamic Link values in `records`, keyed "<linked doctype>::<name>".

	Only linked doctypes that set show_title_field_in_link, have a title field and that the
	user can read get titles; a value with no title is left out.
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


def get_link_title_field(doctype) -> str | None:
	"""The field that gives a linked record's title, as Frappe's Link fields show it; None when it gets no title."""
	if not frappe.db.exists("DocType", doctype, cache=True):
		return None
	meta = frappe.get_meta(doctype)
	title_field = (meta.title_field or "").strip()
	if not meta.show_title_field_in_link or title_field in ("", "name"):
		return None
	if not meta.get_field(title_field):
		return None
	if not (frappe.has_permission(doctype, "select") or frappe.has_permission(doctype, "read")):
		return None
	return title_field


def get_record_link_titles(doc) -> dict[str, str]:
	"""Titles of the records `doc`'s own Link and Dynamic Link fields point to, child rows left out."""
	if get_doc_link_titles:
		titles = get_doc_link_titles(doc, with_children=False)
	else:
		titles = get_title_values_for_link_and_dynamic_link_fields(doc)
	return {key: title for key, title in titles.items() if title}
