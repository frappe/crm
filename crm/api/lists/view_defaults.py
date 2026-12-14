import frappe

from crm.api.lists.defaults import MetaListDefaults
from crm.api.lists.query import KanbanQuery


def get_standard_view_defaults(doctype: str) -> dict:
	"""The sort, group by and kanban field a standard view saves when the client sends none.

	The same defaults get_list_view and get_kanban_view pick, so a saved standard view shows
	what the unsaved one showed: the meta sort, the Group by field (status, else owner) and
	the kanban column field.
	"""
	defaults = MetaListDefaults(frappe.get_meta(doctype))
	return {
		"order_by": defaults.order_by,
		"group_by_field": defaults.group_by_field,
		"column_field": KanbanQuery(doctype, {}, defaults.order_by).default_column_field,
	}
