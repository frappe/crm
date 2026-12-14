import frappe

from crm.api.deprecation import moved_to
from crm.api.lists import get_views as list_get_views


@frappe.whitelist()
@moved_to(list_get_views)
def get_views(doctype: str):
	return list_get_views(doctype)
