import frappe

from crm.api.discovery import ui_only
from crm.api.generic_pages import check_doctype_opens
from crm.api.lists import fields, views

FILTER_FIELD_KEYS = (*fields.LEAN_FIELD_KEYS, "is_tree")
SCRIPT_ROW_FIELDS = ("name", "view", "script", "is_standard", "priority", "creation")


@frappe.whitelist(methods=["GET"])
@ui_only
@frappe.read_only()
def get_list_controls(doctype: str) -> dict:
	"""Return what a list page needs besides its records, in one request.

	Returns {sort_fields, filter_fields, group_by_fields, quick_filters, list_scripts}. The field
	lists hold {fieldname, label}, and filter_fields also fieldtype, options and is_tree (a Link
	to a tree doctype). quick_filters is the fieldnames a manager saved, or None for the
	doctype's standard filters. list_scripts is the enabled List and Kanban CRM Form Script
	rows, each {name, view, script, is_standard, priority, creation}, in the order they run.
	doctype: the DocType of the list.
	"""
	check_doctype_opens(doctype)
	return {
		"sort_fields": fields.get_lean_fields(fields.get_sort_fields(doctype), ("fieldname", "label")),
		"filter_fields": fields.get_lean_fields(fields.get_filter_fields(doctype), FILTER_FIELD_KEYS),
		"group_by_fields": fields.get_lean_fields(
			fields.get_group_by_fields(doctype), ("fieldname", "label")
		),
		"quick_filters": fields.get_quick_filter_fieldnames(doctype),
		"list_scripts": get_list_script_rows(doctype),
	}


@frappe.whitelist(methods=["GET"])
@ui_only
@frappe.read_only()
def get_fields(doctype: str) -> list[dict]:
	"""Return the fields of a doctype a user can set, for the bulk edit dialog.

	Returns [{fieldname, label, fieldtype, options}] in the doctype's order: the fields that hold
	a value and are neither hidden nor read only.
	doctype: the DocType.
	"""
	check_doctype_opens(doctype)
	return fields.get_lean_fields(
		field for field in fields.get_meta_fields(doctype) if not field.hidden and not field.read_only
	)


@frappe.whitelist(methods=["POST"])
@ui_only
def fetch_and_update_kanban_columns(name: str | int) -> list[dict] | None:
	"""Add the column field's new values to a kanban view, as hidden columns.

	Returns the view's kanban columns, each {name, delete?, page_length?}, or None when the
	view is not a kanban view. Any user who can see the view may update it.
	name: the saved kanban view.
	"""
	return views.add_new_kanban_columns(name)


def get_list_script_rows(doctype: str) -> list[dict]:
	# every user who opens the list runs its scripts, as the old get_data gave them
	return frappe.get_all(
		"CRM Form Script",
		filters={"dt": doctype, "view": ["in", ["List", "Kanban"]], "enabled": 1},
		fields=list(SCRIPT_ROW_FIELDS),
		order_by="priority asc, creation asc",
	)
