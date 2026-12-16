import frappe

from crm.api.lists import hooks as list_hooks
from crm.api.lists.query import get_count
from crm.api.record.linking_doctypes import get_dynamic_links, get_static_links

# records a group returns at most, newest first
RECORD_LIMIT = 100
# a group counts its records up to this; past it, count_capped is true
COUNT_LIMIT = 1000
TITLE_FIELDS = {
	"CRM Call Log": ("from", "to"),
	"CRM Deal": ("organization",),
	"CRM Notification": ("message",),
}


def get_connections(doctype: str, name: str | int) -> list[dict]:
	"""One group per doctype with records that link to the record and that the user can read:
	`doctype`, `count` (at most COUNT_LIMIT, `count_capped` when more link) and its newest
	`records` (at most RECORD_LIMIT)."""
	groups = []
	for linking_doctype, links in get_links_by_doctype(doctype).items():
		group = get_group(linking_doctype, links, doctype, name)
		if group["records"]:
			groups.append(group)
	return groups


def get_connection_count(doctype: str, name: str | int, linking_doctype: str) -> int:
	"""Every `linking_doctype` record that links to the record and that the user can read."""
	links = get_links_by_doctype(doctype).get(linking_doctype, [])
	if len(links) == 1 and not has_only_hook_permission(linking_doctype):
		filters = get_link_filters(linking_doctype, links[0], doctype, name)
		return get_count(linking_doctype, filters)
	names = get_linked_names(linking_doctype, links, doctype, name, limit=0)
	if has_only_hook_permission(linking_doctype):
		names = [row_name for row_name in names if frappe.has_permission(linking_doctype, "read", row_name)]
	return len(names)


def get_links_by_doctype(doctype: str) -> dict[str, list[dict]]:
	links = {}
	for link in get_readable_links(doctype):
		links.setdefault(link["doctype"], []).append(link)
	return links


def get_readable_links(doctype: str) -> list[dict]:
	"""The links to `doctype` on doctypes the user can read, as get_linking_doctypes lists them."""
	ignored = set(frappe.get_hooks("ignore_links_on_delete"))
	links = [*get_static_links(doctype), *get_dynamic_links(doctype)]
	return [
		link
		for link in links
		if link["doctype"] not in ignored and frappe.has_permission(link["doctype"], "read")
	]


def get_group(linking_doctype: str, links: list[dict], doctype: str, name: str | int) -> dict:
	rows = {}
	for link in links:
		for row in get_linked_rows(linking_doctype, link, doctype, name):
			rows.setdefault(row.name, row)
	if linking_doctype == doctype:
		rows.pop(name, None)
	newest = sorted(rows.values(), key=lambda row: row.modified, reverse=True)
	readable = [row for row in newest if can_read_row(linking_doctype, row.name)]
	count = len(readable)
	if count > RECORD_LIMIT and not has_only_hook_permission(linking_doctype):
		count = len(get_linked_names(linking_doctype, links, doctype, name, limit=COUNT_LIMIT + 1))
	return {
		"doctype": linking_doctype,
		"count": min(count, COUNT_LIMIT),
		"count_capped": count > COUNT_LIMIT,
		"records": [to_record(linking_doctype, row) for row in readable[:RECORD_LIMIT]],
	}


def get_linked_names(
	linking_doctype: str, links: list[dict], doctype: str, name: str | int, limit: int
) -> set:
	"""The names of `linking_doctype` records that link through any of `links`, at most `limit` per
	link (0 for all); the record itself is left out."""
	names = set()
	for link in links:
		filters = get_link_filters(linking_doctype, link, doctype, name)
		rows = list_hooks.get_list(
			linking_doctype,
			filters=filters,
			fields=["name"],
			order_by=None,
			limit=limit or None,
			distinct=True,
		)
		names.update(row.name for row in rows)
	if linking_doctype == doctype:
		names.discard(name)
	return names


def get_linked_rows(linking_doctype: str, link: dict, doctype: str, name: str | int) -> list:
	"""The newest RECORD_LIMIT + 1 rows of `linking_doctype` that link through `link`; get_list
	applies the user's permission query conditions and user permissions, and the controller's
	get_list hook."""
	return list_hooks.get_list(
		linking_doctype,
		filters=get_link_filters(linking_doctype, link, doctype, name),
		fields=get_row_fields(linking_doctype),
		order_by="modified desc",
		limit=RECORD_LIMIT + 1,
		distinct=True,
	)


def get_link_filters(linking_doctype: str, link: dict, doctype: str, name: str | int) -> list:
	table = linking_doctype
	if link.get("table_fieldname"):
		table = frappe.get_meta(linking_doctype).get_field(link["table_fieldname"]).options
	filters = [[table, link["fieldname"], "=", name]]
	if link.get("doctype_fieldname"):
		filters.append([table, link["doctype_fieldname"], "=", doctype])
	return filters


def get_row_fields(linking_doctype: str) -> list[str]:
	meta = frappe.get_meta(linking_doctype)
	title_fields = TITLE_FIELDS.get(linking_doctype) or (meta.get_title_field(),)
	fields = ["name", "modified", *title_fields]
	if meta.has_field("status"):
		fields.append("status")
	standard = ("name", "modified")
	return list(dict.fromkeys(field for field in fields if field in standard or meta.has_field(field)))


def can_read_row(linking_doctype: str, row_name: str) -> bool:
	if not has_only_hook_permission(linking_doctype):
		return True
	return bool(frappe.has_permission(linking_doctype, "read", row_name))


def has_only_hook_permission(linking_doctype: str) -> bool:
	"""A doctype whose read rule lives only in a has_permission hook, which get_list does not
	apply, so its records are checked one by one; get_connections counts only the ones it returns."""
	has_permission_hooks = frappe.get_hooks("has_permission").get(linking_doctype)
	query_hooks = frappe.get_hooks("permission_query_conditions").get(linking_doctype)
	return bool(has_permission_hooks) and not query_hooks


def to_record(linking_doctype: str, row) -> dict:
	return {
		"name": row.name,
		"title": get_title(linking_doctype, row) or row.name,
		"modified": row.modified,
		"status": row.get("status"),
	}


def get_title(linking_doctype: str, row) -> str | None:
	if linking_doctype == "CRM Call Log":
		return get_call_title(row)
	title_fields = TITLE_FIELDS.get(linking_doctype) or (frappe.get_meta(linking_doctype).get_title_field(),)
	return row.get(title_fields[0])


def get_call_title(call) -> str:
	"""`Call from <from> to <to>`, leaving out a number the call log does not have."""
	number_from, number_to = call.get("from"), call.get("to")
	if number_from and number_to:
		return frappe._("Call from {0} to {1}").format(number_from, number_to)
	if number_from:
		return frappe._("Call from {0}").format(number_from)
	if number_to:
		return frappe._("Call to {0}").format(number_to)
	return frappe._("Call")
