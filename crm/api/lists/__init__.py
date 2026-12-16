import copy
from typing import Literal

import frappe
from frappe import _

from crm.api.generic_pages import check_doctype_opens
from crm.api.lists import views
from crm.api.lists.breakdown import Breakdown
from crm.api.lists.defaults import MetaListDefaults
from crm.api.lists.fields import save_quick_filters
from crm.api.lists.permissions import get_list_permissions
from crm.api.lists.query import KanbanQuery, ListQuery, add_child_filter, prepare_filters
from crm.api.record.link_titles import get_link_titles
from crm.fcrm.doctype.crm_view_settings.site_defaults import save_site_default_columns

LEAN_COLUMN_KEYS = ("key", "label", "type", "width")
# the List view's largest page size; a longer window loads as several pages
MAX_PAGE_LENGTH = 500


@frappe.whitelist(methods=["GET", "POST"])
def get_list_view(
	doctype: str,
	filters: dict | None = None,
	order_by: str | None = None,
	page_length: int = 20,
	start: int = 0,
	view_name: str | int | None = None,
	view_type: Literal["list", "group_by", "cards"] | None = None,
	group_by_field: str | None = None,
	columns: list[dict] | None = None,
	fields: list[str] | None = None,
	count_limit: int = 0,
	child_filter: dict | None = None,
) -> dict:
	"""Return a page of records with their columns, total count and the view used.

	Returns {records, columns, total, total_capped, link_titles, permissions, view}: total is
	the number of matching records, at most count_limit when it is set, and total_capped is
	True when the count stopped at count_limit and more records may match. link_titles maps
	"<linked doctype>::<name>" to the title of each Link and Dynamic Link value shown, and
	permissions maps create, write, delete, submit, cancel, export and import to whether the
	user may. A cards view has no columns: its records have name and fields, and the answer
	leaves out columns.

	Arguments left out come from the saved view, then the user's standard view,
	then the doctype's defaults. Send filters, columns or fields with POST.
	doctype: the DocType to list.
	filters: field filters, such as {"status": "Open"}; "@me" is the current user.
	order_by: the sort, such as "modified desc".
	page_length: the number of records to return, at most 500.
	start: the number of records to skip, for the next page.
	view_name: a saved CRM View Settings to use.
	view_type: "list", "group_by" to group the records by group_by_field, or "cards" for
		records with only name and fields.
	group_by_field: the field to group by; defaults to status, else owner.
	columns: the columns to show, each a dict with key, label, type and width.
	fields: extra fields to fetch for each record.
	count_limit: stop counting the total at this number; 0 counts every record.
	child_filter: list only the records with a child table row whose field holds a value, such as
		{"doctype": "CRM Contacts", "fieldname": "contact", "value": "Jane"}; each record once.
	"""
	check_doctype_opens(doctype)
	view = get_saved_view(doctype, view_name)
	view_type = view_type or view.type or "list"
	if view_type not in ("list", "group_by", "cards"):
		frappe.throw(_("Use get_kanban_view for a kanban view"))

	defaults = MetaListDefaults(frappe.get_meta(doctype))
	filters = filters if filters is not None else view.filters or {}
	order_by = order_by or view.order_by or defaults.order_by
	if view_type == "group_by":
		group_by_field = group_by_field or view.group_by_field or defaults.group_by_field

	query_filters = prepare_filters(doctype, copy.deepcopy(filters))
	if child_filter:
		add_child_filter(doctype, query_filters, child_filter)
	query = ListQuery(
		doctype,
		query_filters,
		order_by,
		min(max(page_length, 1), MAX_PAGE_LENGTH),
		view_type,
		group_by_field,
		max(start, 0),
	).run(copy.deepcopy(columns) or view.columns, view.rows, fields)
	total, total_capped = query.get_total(count_limit)
	columns = (
		{}
		if view_type == "cards"
		else {"columns": [{key: column.get(key) for key in LEAN_COLUMN_KEYS} for column in query.columns]}
	)
	return {
		"records": query.records,
		**columns,
		"total": total,
		"total_capped": total_capped,
		"link_titles": get_link_titles(doctype, query.records),
		"permissions": get_list_permissions(doctype),
		"view": {
			"name": view_name,
			"type": view_type,
			"filters": filters,
			"order_by": order_by,
			"group_by_field": group_by_field,
		},
	}


@frappe.whitelist(methods=["GET", "POST"])
def get_kanban_view(
	doctype: str,
	filters: dict | None = None,
	order_by: str | None = None,
	view_name: str | int | None = None,
	column_field: str | None = None,
	title_field: str | None = None,
	card_fields: list[str] | None = None,
	kanban_columns: list[dict] | None = None,
	fields: list[str] | None = None,
) -> dict:
	"""Return the kanban columns of a doctype, each with a page of records.

	Returns {columns, hidden_columns, total, link_titles, permissions, view}, with link_titles
	and permissions as get_list_view returns them. Each record carries _email_count,
	_comment_count, _task_count and _note_count. hidden_columns names the columns shown
	only under Add Column: those the view hid, and on a User field the users with no records.

	Arguments left out come from the saved view, then the doctype's defaults.
	With no Select field to use, columns is empty and column_field is None.
	Send filters, card_fields, kanban_columns or fields with POST.
	doctype: the DocType to show.
	filters: field filters, such as {"status": "Open"}; "@me" is the current user.
	order_by: the sort within each column, such as "modified desc".
	view_name: a saved kanban CRM View Settings to use.
	column_field: the Select or Link field whose values are the columns.
	title_field: the field shown as each card's title.
	card_fields: the fields shown on each card.
	kanban_columns: the columns, each a dict with name and optional page_length.
	fields: extra fields to fetch for each card.
	"""
	check_doctype_opens(doctype)
	view = get_saved_view(doctype, view_name)
	if view_name and view.type != "kanban":
		frappe.throw(_("Use get_list_view for a list or group by view"))

	defaults = MetaListDefaults(frappe.get_meta(doctype))
	filters = filters if filters is not None else view.filters or {}
	order_by = order_by or view.order_by or defaults.order_by
	query = KanbanQuery(doctype, prepare_filters(doctype, copy.deepcopy(filters)), order_by)
	query.column_field = column_field or view.column_field or query.default_column_field
	# a view's stored columns are values of its own column field, not of one the caller picks
	saved_columns = None if column_field and column_field != view.column_field else view.kanban_columns
	query.run(
		kanban_columns or saved_columns,
		title_field or view.title_field,
		card_fields or view.kanban_fields,
		extra_fields=fields,
	)
	return {
		"columns": [
			get_lean_kanban_column(column) for column in query.columns if not column["column"].get("delete")
		],
		"hidden_columns": [column["name"] for column in query.kanban_columns if column.get("delete")],
		"total": query.total,
		"link_titles": get_link_titles(doctype, query.link_values),
		"permissions": get_list_permissions(doctype),
		"view": {
			"name": view_name,
			"type": "kanban",
			"filters": filters,
			"order_by": order_by,
			"column_field": query.column_field,
			"title_field": query.title_field,
			"card_fields": query.kanban_fields,
		},
	}


@frappe.whitelist(methods=["GET"])
def get_breakdown(
	doctype: str,
	group_by: list[str],
	aggregates: list[dict] | None = None,
	filters: dict | None = None,
	order_by: str | None = None,
	start: int = 0,
	page_length: int = 50,
	with_totals: bool = False,
) -> dict:
	"""Return a doctype's records grouped by fields, with counts and sums per group.

	Returns {rows, has_more, total_count, total_capped, totals}. Each row has the group fields'
	values and one key per aggregate: "count", or the function and the field, such as
	"sum_deal_value". Grouped by _assign, a record counts under each of its assignees.
	total_count is the number of groups, at most 1000; total_capped is True when more groups match.
	totals has the aggregates over every matching record, or None when with_totals is False.
	Send group_by, aggregates and filters in a QUERY request body.
	doctype: the DocType to break down.
	group_by: 1 to 5 fields to group by, such as ["status"]; also _assign, owner, _user_tags.
	aggregates: up to 10 values per group, each {"function": "count"} or {"function": "sum",
		"fieldname": "deal_value"}, with sum, avg, min or max of a number field (min and max also
		take dates); none gives the groups alone.
	filters: field filters, such as {"status": "Open"}; "@me" is the current user.
	order_by: a group field or an aggregate key, then asc or desc, such as "count desc";
		defaults to the first aggregate, largest first.
	start: the number of groups to skip, for the next page.
	page_length: the number of groups to return, at most 500.
	with_totals: also return the aggregates over every matching record.
	"""
	check_doctype_opens(doctype)
	breakdown = Breakdown(
		doctype, group_by, aggregates, prepare_filters(doctype, copy.deepcopy(filters)), order_by
	)
	return breakdown.get_page(start, page_length, with_totals)


@frappe.whitelist(methods=["POST"])
def set_quick_filters(doctype: str, fieldnames: list[str]) -> None:
	"""Set the quick filters shown above a doctype's list, for every user.

	doctype: the DocType.
	fieldnames: the fields to show as quick filters, in order.
	"""
	frappe.only_for(("System Manager", "Sales Manager"))
	save_quick_filters(doctype, fieldnames)


@frappe.whitelist(methods=["POST"])
def set_default_columns(
	doctype: str, columns: list[dict], view_type: Literal["list", "group_by"] = "list"
) -> dict:
	"""Set a list's columns, order and widths for everyone who has not changed it.

	doctype: the DocType.
	columns: the columns in order, each {"key", "label", "width"?}; "type" and "options" are kept too.
	view_type: "list" or "group_by"; a view type with no default of its own uses the list's.
	"""
	frappe.only_for(("System Manager", "Sales Manager"))
	check_doctype_opens(doctype)
	view = save_site_default_columns(doctype, view_type, columns)
	return {"name": view.name, "columns": frappe.parse_json(view.columns)}


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_views(doctype: str | None = None) -> list[dict]:
	"""Return the saved list views the user can see, with the user's defaults.

	Returns CRM View Settings rows: every public view and the user's own, the standard ones too.
	filters, columns, rows, kanban_columns, kanban_fields and group_by_settings are JSON text.
	is_default is 1 on the user's default view of its DocType. Needs read on CRM View Settings
	and on the DocType; with none, views of DocTypes the user cannot read are left out.
	doctype: the DocType whose views to return; empty for every DocType.
	"""
	return views.get_views(doctype)


@frappe.whitelist(methods=["POST"])
def save_view(
	doctype: str,
	label: str | None = None,
	filters: dict | None = None,
	columns: list[dict] | None = None,
	view_type: Literal["list", "group_by", "kanban", "cards"] | None = None,
	order_by: str | None = None,
	group_by_field: str | None = None,
	group_by_settings: dict | None = None,
	column_field: str | None = None,
	title_field: str | None = None,
	kanban_columns: list[dict] | None = None,
	kanban_fields: list[str] | None = None,
	icon: str | None = None,
	is_public: bool | None = None,
	is_pinned: bool | None = None,
	is_standard: bool = False,
	name: str | int | None = None,
) -> dict:
	"""Create or update a saved list view of a doctype.

	Returns {name, label, dt, type, public, pinned, is_standard}. Without name it creates a view
	for the user; with name it updates that view, and arguments left out keep their saved value.
	A new view gets the doctype's default columns, or kanban columns, when none are given.
	doctype: the DocType the view lists.
	label: the view's name in the views menu; needed for a new view that is not standard.
	filters: field filters, such as {"status": "Open"}; "@me" is the current user.
	columns: the columns in order, each {"key", "label", "type", "width"?}.
	view_type: "list", "group_by", "kanban" or "cards"; defaults to "list" for a new view.
	order_by: the sort, such as "modified desc".
	group_by_field: the field a group_by view groups by.
	group_by_settings: how the list groups its rows, as the list sets it; {} clears it.
	column_field: the Select or Link field whose values are a kanban view's columns.
	title_field: the field shown as each kanban card's title.
	kanban_columns: a kanban view's columns, each {"name", "delete"?: hidden, "page_length"?}.
	kanban_fields: the fields shown on each kanban card.
	icon: an emoji or a lucide icon name shown beside the label.
	is_public: make the view public for everyone, or private; only a Sales Manager may.
	is_pinned: pin the view in the sidebar, or unpin it.
	is_standard: save the user's standard view of view_type, which has no name of its own.
	name: the view to update; leave empty to create one.
	"""
	values = {
		"label": label,
		"filters": filters,
		"columns": columns,
		"order_by": order_by,
		"group_by_field": group_by_field,
		"group_by_settings": group_by_settings,
		"column_field": column_field,
		"title_field": title_field,
		"kanban_columns": kanban_columns,
		"kanban_fields": kanban_fields,
		"icon": icon,
	}
	saver = views.ViewSaver(doctype, view_type, None if is_standard else name, is_standard)
	return views.get_saved_view_row(saver.save(values, is_public, is_pinned))


@frappe.whitelist(methods=["POST"])
def delete_view(name: str | int) -> None:
	"""Delete a saved list view.

	The view's user may delete it, a Sales Manager a public view, a System Manager any view.
	name: the view to delete.
	"""
	views.delete_view(name)


@frappe.whitelist(methods=["POST"])
def set_default_view(
	name: str | int | None = None,
	doctype: str | None = None,
	view_type: Literal["list", "group_by", "kanban", "cards"] | None = None,
) -> dict:
	"""Make a view the user's default view of its DocType.

	Returns {name, dt}. No one else's default changes.
	name: a saved view the user can see; leave empty for the user's standard view.
	doctype: the standard view's DocType, when no name is given.
	view_type: the standard view's type, when no name is given; defaults to "list".
	"""
	return views.set_default_view(name, doctype, view_type)


def get_saved_view(doctype, name):
	"""The parsed settings of a saved view the user can see; empty when no name is given."""
	if not name:
		return frappe._dict()

	frappe.has_permission("CRM View Settings", "read", throw=True)
	if not frappe.get_all(
		"CRM View Settings",
		filters={"name": name, "dt": doctype},
		or_filters=views.get_visibility_filters(frappe.session.user),
		limit=1,
	):
		raise frappe.PermissionError(_("View {0} is not a view of {1}").format(name, doctype))

	view = frappe.get_doc("CRM View Settings", name)

	columns, rows = (None, None) if view.load_default_columns else (view.columns, view.rows)
	return frappe._dict(
		type=view.type,
		filters=frappe.parse_json(view.filters or "null"),
		order_by=view.order_by,
		group_by_field=view.group_by_field,
		columns=frappe.parse_json(columns or "null"),
		rows=frappe.parse_json(rows or "null"),
		column_field=view.column_field,
		title_field=view.title_field,
		kanban_columns=frappe.parse_json(view.kanban_columns or "null"),
		kanban_fields=frappe.parse_json(view.kanban_fields or "null"),
	)


def get_lean_kanban_column(column):
	kanban_column = column["column"]
	return {
		"name": kanban_column.get("name"),
		"count": kanban_column.get("count"),
		"total": kanban_column.get("all_count"),
		"records": column["data"],
	}
