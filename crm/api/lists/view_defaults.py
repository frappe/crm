import frappe

from crm.api.generic_pages import has_hand_built_page
from crm.api.lists.defaults import MetaListDefaults
from crm.api.lists.query import KanbanQuery

BUILT_IN_VIEW_DEFAULTS = {"order_by": "modified desc", "group_by_field": "owner", "column_field": "status"}


def get_standard_view_defaults(doctype: str) -> dict:
	"""The sort, group by and kanban field a standard view saves when the client sends none.

	Hand-built pages keep CRM's fixed defaults. Any other doctype gets the defaults get_list_view
	and get_kanban_view pick: the meta sort and a Select field, or None when it has no Select.
	"""
	if has_hand_built_page(doctype):
		return dict(BUILT_IN_VIEW_DEFAULTS)
	defaults = MetaListDefaults(frappe.get_meta(doctype))
	return {
		"order_by": defaults.order_by,
		"group_by_field": defaults.select_field,
		"column_field": KanbanQuery(doctype, {}, defaults.order_by).default_column_field,
	}
