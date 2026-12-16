# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe import _

from crm.record_search import SEARCH_TYPES, get_row_fields

# rows per relation: a busy organization has hundreds of deals, the palette ranks a few
RELATED_LIMIT = 20

# The records tied to an open one, as (doctype, its field, the open record's field). A field
# "contacts.contact" is a child table's on the open record; "CRM Contacts.contact" one on the found
# doctype, by the child doctype's name, as frappe.get_list filters take it.
RELATIONS = {
	"CRM Deal": [
		("Contact", "name", "contacts.contact"),
		("CRM Organization", "name", "organization"),
		("CRM Lead", "name", "lead"),
	],
	"CRM Lead": [("CRM Deal", "lead", "name")],
	"Contact": [
		("CRM Deal", "CRM Contacts.contact", "name"),
		("CRM Organization", "name", "company_name"),
	],
	"CRM Organization": [
		("Contact", "company_name", "name"),
		("CRM Deal", "organization", "name"),
	],
}


def get_related_records(doctype: str, name: str) -> list[dict]:
	"""The readable records tied to one the user can read, in search_records' row shape."""
	relations = RELATIONS.get(doctype)
	if not relations:
		return []
	sources = {source: source.replace(".", "_") for _related, _field, source in relations}
	record_rows = _get_readable_rows(doctype, name, sources)
	rows = []
	for related, field, source in relations:
		values = list(dict.fromkeys(row[sources[source]] for row in record_rows if row[sources[source]]))
		if values:
			rows += _get_rows(related, field, values)
	return rows


def _get_readable_rows(doctype: str, name: str, sources: dict[str, str]):
	"""The open record's values, one row per child row a "table.field" source reads."""
	fields = [f"{source} as {alias}" for source, alias in sources.items()]
	rows = frappe.get_list(doctype, filters={"name": name}, fields=fields, limit_page_length=RELATED_LIMIT)
	if not rows:
		frappe.throw(_("{0} {1} not found").format(_(doctype), name), frappe.DoesNotExistError)
	return rows


def _get_rows(doctype: str, field: str, values: list[str]) -> list[dict]:
	title_field = SEARCH_TYPES[doctype][1]
	child, _dot, column = field.rpartition(".")
	condition = [child or doctype, column, "in", values]
	rows = frappe.get_list(
		doctype,
		fields=list(dict.fromkeys(["name", title_field, *get_row_fields(doctype)])),
		filters=[condition],
		order_by="modified desc",
		limit_page_length=RELATED_LIMIT,
		distinct=bool(child),
	)
	return [
		{
			"doctype": doctype,
			"name": row.name,
			"title": row.get(title_field) or row.name,
			**{field: row.get(field) for field in get_row_fields(doctype)},
		}
		for row in rows
	]
