from typing import Literal

import frappe
from frappe import _

from crm.api import check_app_permission
from crm.fcrm import sidebar
from crm.form_layout import fields as form_fields
from crm.page_scripts import context
from crm.page_scripts.rows import ScriptRows


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_link_targets(query: str = "", limit: int = 50) -> dict:
	"""Return the record types a new Link field can point to, CRM's own first.

	Returns targets ([{name, label, is_crm}], label without a "CRM " start) and has_more.
	query: text the DocType name contains.
	limit: the most targets to return, 200 at most.
	"""
	form_fields.check_can_change_fields()
	return form_fields.get_link_targets(query, min(int(limit), 200))


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_child_tables(query: str = "", limit: int = 50, has_link_field: bool = False) -> dict:
	"""Return the child tables a new Table field can hold, CRM's own first.

	Returns targets ([{name, label, is_crm}], label without a "CRM " start) and has_more.
	query: text the DocType name contains.
	limit: the most tables to return, 200 at most.
	has_link_field: only tables with a Link field, as a Table MultiSelect needs.
	"""
	form_fields.check_can_change_fields()
	return form_fields.get_child_tables(query, min(int(limit), 200), has_link_field)


@frappe.whitelist(methods=["POST"])
def reorder_scripts(doctype: str, view: Literal["Form", "List", "Kanban"], names: list[str]) -> list[dict]:
	"""Set the order a page's scripts win in: the first name wins.

	Returns the rows as get_scripts does, in the new order. Priorities become 10, 20, 30, ...
	from the last name up.
	doctype: the doctype whose page the scripts are for.
	view: Form (the record page), List (the list page) or Kanban (the kanban board's cards).
	names: every script of the page once, in the new order, from get_scripts.
	"""
	frappe.only_for("System Manager")
	context.check_page_doctype(doctype)
	ScriptRows(doctype, view).reorder(names)
	return ScriptRows(doctype, view).get_listed_rows()


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_sidebar() -> list[dict]:
	"""Return the CRM sidebar rows the current user sees, in the order they draw.

	The rows are the shipped "Frappe CRM" sidebar, then the site's layer, then the user's own.
	Hidden rows, the rows of a hidden section, DocTypes the user cannot read and saved views the
	user cannot open are left out.
	Each row has key, type ("CRM Page", "View Section", "Section Break", "Link" or "View"), label,
	icon, link_type, link_to, child (1 for a row in the section above it), collapsible and
	keep_closed. A section is a "Section Break" row followed by its rows with child 1.
	A "View" row opens a saved view: link_type is "CRM View Settings" and link_to the view's name.
	"""
	check_crm_user()
	return sidebar.get_items()


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_sidebar_layer(layer: Literal["user", "site"] = "user") -> dict:
	"""Return one layer of the CRM sidebar for editing.

	layer: "user" for the current user's own layer, or "site" for everyone's (System Manager
	and Sales Manager only).
	Returns Frappe's editor state: `items` (the sidebar as this layer shows it, hidden rows
	included with hidden 1, and added 1 on rows this layer added), `below` (the same sidebar
	without this layer), `modified` (the layer's stamp, "" when it has none), `item_types` (the
	types a row can be added as) and, for "user", `site_modified`. Rows of `items` and `below`
	for a DocType the user cannot read, or a saved view the user cannot open, carry no_access 1.
	"""
	check_crm_user()
	return sidebar.get_layer(layer)


@frappe.whitelist(methods=["POST"])
def save_sidebar_layer(
	layer: Literal["user", "site"],
	items: list[dict],
	modified: str | None = None,
	site_modified: str | None = None,
) -> dict:
	"""Save the whole ordered sidebar a layer shows; Frappe stores only the changes.

	layer: "user" or "site", as in get_sidebar_layer.
	items: every row in order, in the shape get_sidebar_layer returns, after the edits. A new
	row has no key and added 1. Sending `below` resets the layer to the one under it.
	modified: the layer's `modified` from get_sidebar_layer.
	site_modified: for "user", the `site_modified` from get_sidebar_layer.
	The save fails with TimestampMismatchError if either layer changed since. Returns the layer
	as get_sidebar_layer returns it after the save.
	"""
	check_crm_user()
	return sidebar.save(layer, items, modified, site_modified)


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def search_sidebar_doctypes(txt: str = "") -> list[str]:
	"""Return up to 20 DocTypes the current user can read that have a list to open.

	Single, child table and virtual DocTypes are left out.
	txt: part of the DocType's name.
	"""
	check_crm_user()
	return sidebar.search_doctypes(txt)


def check_crm_user():
	if not check_app_permission():
		frappe.throw(_("You do not have permission to access Frappe CRM"), frappe.PermissionError)
