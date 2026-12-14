from typing import Literal

import frappe
from frappe import _

from crm.api import check_app_permission
from crm.fcrm import sidebar


@frappe.whitelist(methods=["GET"])
def get_sidebar() -> list[dict]:
	"""Return the CRM sidebar rows the current user sees, in the order they draw.

	The rows are the shipped "Frappe CRM" sidebar, then the site's layer, then the user's own.
	Hidden rows, the rows of a hidden section, DocTypes the user cannot read and saved views the
	user cannot open are left out.
	Each row has key, type ("CRM Page", "View Section", "Section Break", "Link" or "View"), label,
	icon, link_type, link_to, child (1 for a row in the section above it), collapsible and
	keep_closed. A section is a "Section Break" row followed by its rows with child 1.
	A "View" row opens a saved view: link_type is "CRM View Settings" and link_to the view's name.
	A "Link" row with link_type "URL" opens its url, a web address or a path on this site, and
	also has open_in_new_tab.
	"""
	check_crm_user()
	return sidebar.get_items()


@frappe.whitelist(methods=["GET"])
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
def search_sidebar_doctypes(txt: str = "") -> list[str]:
	"""Return up to 20 DocTypes the current user can read that have a list to open.

	Single, child table and virtual DocTypes are left out. txt: part of the DocType's name.
	"""
	check_crm_user()
	return sidebar.search_doctypes(txt)


def check_crm_user():
	if not check_app_permission():
		frappe.throw(_("You do not have permission to access Frappe CRM"), frappe.PermissionError)
