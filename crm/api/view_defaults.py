import frappe
from frappe.model.document import get_controller

from crm.api.generic_pages import has_hand_built_page
from crm.api.list_defaults import MetaListDefaults
from crm.api.list_query import KanbanQuery

BUILT_IN_VIEW_DEFAULTS = {"order_by": "modified desc", "group_by_field": "owner", "column_field": "status"}


def get_standard_view_defaults(doctype: str) -> dict:
	"""The sort, group by and kanban field a standard view saves when the client sends none.

	Hand-built pages keep CRM's fixed defaults. Any other doctype gets the defaults get_list_view
	and get_kanban_view pick: the meta sort, the Group by field (status, else owner) and the
	kanban column field, None when it has no Select.
	"""
	if has_hand_built_page(doctype):
		return dict(BUILT_IN_VIEW_DEFAULTS)
	defaults = MetaListDefaults(frappe.get_meta(doctype))
	return {
		"order_by": defaults.order_by,
		"group_by_field": defaults.group_by_field,
		"column_field": KanbanQuery(doctype, {}, defaults.order_by).default_column_field,
	}


def get_default_list_columns(doctype: str) -> tuple[list, list]:
	"""The columns and rows a saved view stores when the client sends none.

	The controller's default_list_data, else the meta defaults, as ListQuery picks them.
	"""
	controller = get_controller(doctype)
	if hasattr(controller, "default_list_data"):
		data = controller.default_list_data()
		return data.get("columns"), data.get("rows")
	defaults = MetaListDefaults(frappe.get_meta(doctype))
	return defaults.columns, defaults.rows


def get_default_column_widths(doctype: str) -> dict[str, str]:
	"""Each default column's width by its key, for the columns that have one."""
	columns, _rows = get_default_list_columns(doctype)
	return {column["key"]: column["width"] for column in columns or [] if column.get("width")}
