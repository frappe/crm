import frappe
from frappe.model.dynamic_links import get_dynamic_link_map
from frappe.model.rename_doc import get_link_fields

TABLE_FIELDTYPES = ("Table", "Table MultiSelect")


def get_linking_doctypes(doctype: str) -> list[dict]:
	"""The doctypes whose records can link to a record of `doctype` and that the user can
	create, one entry per link: `fieldname` holds the link, `doctype_fieldname` the
	doctype of a Dynamic Link, and `table_fieldname` the child table that holds the
	field when the link sits in a row."""
	links = [*get_static_links(doctype), *get_dynamic_links(doctype)]
	ignored = set(frappe.get_hooks("ignore_links_on_delete"))
	seen = set()
	result = []
	for link in links:
		key = tuple(link.values())
		if key in seen or link["doctype"] in ignored or not can_create(link["doctype"]):
			continue
		seen.add(key)
		result.append(link)
	return result


def get_static_links(doctype: str) -> list[dict]:
	links = []
	for field in get_link_fields(doctype):
		if field.get("issingle"):
			continue
		links.extend(to_links(field["parent"], {"fieldname": field["fieldname"]}))
	return links


def get_dynamic_links(doctype: str) -> list[dict]:
	links = []
	for field in get_dynamic_link_map().get(doctype, []):
		if frappe.get_meta(field.parent).issingle:
			continue
		link = {"fieldname": field.fieldname, "doctype_fieldname": field.options}
		links.extend(to_links(field.parent, link))
	return links


def to_links(parent: str, link: dict) -> list[dict]:
	"""A link field on `parent`; when `parent` is a child table, one link per doctype
	that holds the table."""
	if not frappe.get_meta(parent).istable:
		return [{"doctype": parent, **link}]
	return [
		{"doctype": row.parent, **link, "table_fieldname": row.fieldname} for row in get_table_fields(parent)
	]


def get_table_fields(child_doctype: str) -> list:
	filters = {"fieldtype": ("in", TABLE_FIELDTYPES), "options": child_doctype}
	fields = ["parent", "fieldname"]
	standard = frappe.get_all("DocField", filters=filters, fields=fields)
	custom = frappe.get_all("Custom Field", filters=filters, fields=["dt", "fieldname"])
	return [*standard, *(frappe._dict(parent=row.dt, fieldname=row.fieldname) for row in custom)]


def can_create(doctype: str) -> bool:
	meta = frappe.get_meta(doctype)
	if meta.issingle or meta.istable or meta.is_virtual:
		return False
	return bool(frappe.has_permission(doctype, "create"))
