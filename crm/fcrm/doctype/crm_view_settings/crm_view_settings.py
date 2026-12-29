# Copyright (c) 2023, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt
import json

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import parse_json

from crm.api.generic_pages import BUILT_IN_PAGE_DOCTYPES
from crm.api.list_query import get_link_column_names
from crm.api.view_defaults import get_default_list_columns, get_standard_view_defaults


class CRMViewSettings(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		column_field: DF.Data | None
		columns: DF.Code | None
		dt: DF.Link | None
		filters: DF.Code | None
		group_by_field: DF.Data | None
		group_by_settings: DF.Code | None
		icon: DF.Data | None
		is_default: DF.Check
		is_standard: DF.Check
		kanban_columns: DF.Code | None
		kanban_fields: DF.Code | None
		label: DF.Data | None
		load_default_columns: DF.Check
		name: DF.Int | None
		order_by: DF.Code | None
		pinned: DF.Check
		public: DF.Check
		route_name: DF.Data | None
		rows: DF.Code | None
		title_field: DF.Data | None
		type: DF.Literal["list", "group_by", "kanban"]
		user: DF.Link | None
	# end: auto-generated types

	def on_trash(self):
		"""A deleted view stops being anyone's default, so the next default in line applies."""
		if not self.dt:
			return
		key = get_default_view_key(self.dt)
		parents = frappe.get_all(
			"DefaultValue", filters={"defkey": key, "defvalue": str(self.name)}, pluck="parent"
		)
		for parent in parents:
			frappe.defaults.clear_default(key, parent=parent)


@frappe.whitelist()
def create(view: dict):
	view = frappe._dict(view)

	view.filters = parse_json(view.filters) or {}
	view.columns = parse_json(view.columns or "[]")
	view.rows = parse_json(view.rows or "[]")
	view.kanban_columns = parse_json(view.kanban_columns or "[]")
	view.kanban_fields = parse_json(view.kanban_fields or "[]")

	default_rows = sync_default_rows(view.doctype)
	view.rows = view.rows + default_rows if default_rows else view.rows
	view.rows = remove_duplicates(view.rows)

	if not view.kanban_columns and view.type == "kanban":
		view.kanban_columns = sync_default_columns(view)
	elif not view.columns:
		view.columns = sync_default_columns(view)

	doc = frappe.new_doc("CRM View Settings")
	doc.name = view.label
	doc.label = view.label
	doc.type = view.type or "list"
	doc.icon = view.icon
	doc.dt = view.doctype
	doc.user = frappe.session.user
	doc.route_name = get_view_route_name(view)
	doc.load_default_columns = view.load_default_columns or False
	doc.filters = json.dumps(view.filters)
	doc.order_by = view.order_by
	doc.group_by_field = view.group_by_field
	doc.group_by_settings = dump_group_by_settings(view.group_by_settings)
	doc.column_field = view.column_field
	doc.title_field = view.title_field
	doc.kanban_columns = json.dumps(view.kanban_columns)
	doc.kanban_fields = json.dumps(view.kanban_fields)
	doc.columns = json.dumps(view.columns)
	doc.rows = json.dumps(view.rows)
	doc.insert()
	return doc


@frappe.whitelist()
def update(view: dict):
	view = frappe._dict(view)

	filters = parse_json(view.filters or {})
	columns = parse_json(view.columns or [])
	rows = parse_json(view.rows or [])
	kanban_columns = parse_json(view.kanban_columns or [])
	kanban_fields = parse_json(view.kanban_fields or [])

	default_rows = sync_default_rows(view.doctype)
	rows = rows + default_rows if default_rows else rows
	rows = remove_duplicates(rows)

	doc = frappe.get_doc("CRM View Settings", view.name)
	check_permission(doc)

	doc.label = view.label
	doc.type = view.type or "list"
	doc.icon = view.icon
	doc.route_name = get_view_route_name(view)
	doc.load_default_columns = view.load_default_columns or False
	doc.filters = json.dumps(filters)
	doc.order_by = view.order_by
	doc.group_by_field = view.group_by_field
	doc.group_by_settings = dump_group_by_settings(view.group_by_settings)
	doc.column_field = view.column_field
	doc.title_field = view.title_field
	doc.kanban_columns = json.dumps(kanban_columns)
	doc.kanban_fields = json.dumps(kanban_fields)
	doc.columns = json.dumps(columns)
	doc.rows = json.dumps(rows)
	doc.save()
	return doc


@frappe.whitelist()
def delete(name: str | int):
	if frappe.db.exists("CRM View Settings", name):
		doc = frappe.get_doc("CRM View Settings", name)
		check_permission(doc)
		frappe.delete_doc("CRM View Settings", name)


@frappe.whitelist()
def public(name: str | int, value: bool | int):
	if frappe.session.user != "Administrator" and "Sales Manager" not in frappe.get_roles():
		frappe.throw(_("Not permitted"), frappe.PermissionError)

	doc = frappe.get_doc("CRM View Settings", name)
	if doc.pinned:
		doc.pinned = False
	doc.public = bool(value)
	doc.user = "" if value else frappe.session.user
	doc.save()


@frappe.whitelist()
def pin(name: str | int, value: bool | int):
	doc = frappe.get_doc("CRM View Settings", name)
	check_permission(doc)
	doc.pinned = bool(value)
	doc.save()


def check_permission(doc):
	"""Administrator and System Manager can edit any view.
	If view is public, Sales Manager can edit.
	If view is private, only the view owner can edit."""
	if frappe.session.user == "Administrator" or "System Manager" in frappe.get_roles():
		pass
	elif doc.public and "Sales Manager" in frappe.get_roles():
		pass
	elif doc.user and doc.user == frappe.session.user:
		pass
	else:
		frappe.throw(_("Not permitted"), frappe.PermissionError)


def get_visibility_filters(user: str | None) -> dict:
	"""The `or_filters` that pick the saved views `user` may see: every public view and the user's
	own. Only `public` makes a view public: a public view's `user` does not narrow it, and a view
	that is not public and has no user is no one's. With no user, public views only."""
	if not user:
		return {"public": 1}
	return {"public": 1, "user": user}


def remove_duplicates(l):
	return list(dict.fromkeys(l))


def sync_default_rows(doctype, type="list"):
	return get_default_list_columns(doctype)[1] or []


def sync_default_columns(view):
	doctype = view.dt or view.doctype
	if view.type != "kanban":
		return get_default_list_columns(doctype)[0] or []
	field = frappe.get_meta(doctype).get_field(view.column_field) if view.column_field else None
	if not field:
		return []
	if field.fieldtype == "Link":
		return get_link_column_names(doctype, field.options, field.fieldname)
	if field.fieldtype == "Select":
		return [{"name": option} for option in field.options.split("\n")]
	return []


@frappe.whitelist(methods=["POST"])
def set_as_default(name: str | int | None = None, type: str | None = None, doctype: str | None = None):
	"""Make a view the caller's default view of its DocType; no one else's default changes.

	name: a saved view the caller can see. Leave empty to use the caller's standard view.
	type: the standard view's type (list, group_by or kanban) when no name is given.
	doctype: the standard view's DocType when no name is given.
	"""
	frappe.has_permission("CRM View Settings", "read", throw=True)
	if name:
		doctype = get_visible_view_doctype(name)
	elif not doctype:
		frappe.throw(_("Give a view name or a DocType"))
	else:
		name = get_standard_view_name(doctype, type or "list")
	frappe.defaults.set_user_default(get_default_view_key(doctype), name)


def get_default_view_key(doctype: str) -> str:
	"""The frappe.defaults key that holds a user's default view of `doctype`."""
	return f"crm_default_view:{doctype}"


def get_default_view_name(doctype: str, user: str | None = None) -> str | None:
	"""The user's default view of `doctype`; a global default (set on upgrade) applies to users without one."""
	return frappe.defaults.get_user_default(get_default_view_key(doctype), user)


def get_visible_view_doctype(name: str | int) -> str:
	"""The DocType of a saved view the caller can see; a PermissionError for any other view."""
	doctypes = frappe.get_all(
		"CRM View Settings",
		filters={"name": name},
		or_filters=get_visibility_filters(frappe.session.user),
		pluck="dt",
		limit=1,
	)
	if not doctypes:
		frappe.throw(_("You cannot see view {0}").format(name), frappe.PermissionError)
	if not doctypes[0]:
		frappe.throw(_("View {0} has no DocType").format(name))
	return doctypes[0]


def get_standard_view_name(doctype: str, view_type: str) -> str | int:
	"""The caller's standard view of this type; made with the doctype's defaults when it does not exist."""
	filters = {"dt": doctype, "type": view_type, "is_standard": 1, "user": frappe.session.user}
	return (
		frappe.db.exists("CRM View Settings", filters)
		or create_or_update_standard_view({"type": view_type, "doctype": doctype}).name
	)


def dump_group_by_settings(value):
	"""Store the grouping as JSON text, from the list's object or a saved view's stored text."""
	return json.dumps(parse_json(value)) if value else None


@frappe.whitelist()
def create_or_update_standard_view(view: dict):
	view = frappe._dict(view)

	filters = parse_json(view.filters) or {}
	columns = parse_json(view.columns or "[]")
	rows = parse_json(view.rows or "[]")
	kanban_columns = parse_json(view.kanban_columns or "[]")
	kanban_fields = parse_json(view.kanban_fields or "[]")
	defaults = get_standard_view_defaults(view.doctype)
	view.column_field = view.column_field or defaults["column_field"]

	default_rows = sync_default_rows(view.doctype, view.type)
	rows = rows + default_rows if default_rows else rows
	rows = remove_duplicates(rows)

	if not kanban_columns and view.type == "kanban":
		kanban_columns = sync_default_columns(view)
	elif not columns:
		columns = sync_default_columns(view)

	doc = frappe.db.exists(
		"CRM View Settings",
		{"dt": view.doctype, "type": view.type or "list", "is_standard": True, "user": frappe.session.user},
	)
	if doc:
		doc = frappe.get_doc("CRM View Settings", doc)
		doc.label = view.label
		doc.type = view.type or "list"
		doc.route_name = get_view_route_name(view)
		doc.load_default_columns = view.load_default_columns or False
		doc.filters = json.dumps(filters)
		doc.order_by = view.order_by or defaults["order_by"]
		doc.group_by_field = view.group_by_field or defaults["group_by_field"]
		doc.group_by_settings = dump_group_by_settings(view.group_by_settings)
		doc.column_field = view.column_field
		doc.title_field = view.title_field
		doc.kanban_columns = json.dumps(kanban_columns)
		doc.kanban_fields = json.dumps(kanban_fields)
		doc.columns = json.dumps(columns)
		doc.rows = json.dumps(rows)
		doc.save()
	else:
		doc = frappe.new_doc("CRM View Settings")

		label = "List"
		if view.type == "group_by":
			label = "Group By"
		elif view.type == "kanban":
			label = "Kanban"

		doc.name = view.label or label
		doc.label = view.label or label
		doc.type = view.type or "list"
		doc.dt = view.doctype
		doc.user = frappe.session.user
		doc.route_name = get_view_route_name(view)
		doc.load_default_columns = view.load_default_columns or False
		doc.filters = json.dumps(filters)
		doc.order_by = view.order_by or defaults["order_by"]
		doc.group_by_field = view.group_by_field or defaults["group_by_field"]
		doc.group_by_settings = dump_group_by_settings(view.group_by_settings)
		doc.column_field = view.column_field
		doc.title_field = view.title_field
		doc.kanban_columns = json.dumps(kanban_columns)
		doc.kanban_fields = json.dumps(kanban_fields)
		doc.columns = json.dumps(columns)
		doc.rows = json.dumps(rows)
		doc.is_standard = True
		doc.insert()

	return doc


@frappe.whitelist(methods=["POST"])
def fetch_and_update_kanban_columns(name: str | int):
	"""Sync columns only for a view the caller may edit."""
	doc = frappe.get_doc("CRM View Settings", name)
	check_permission(doc)
	if doc.type != "kanban":
		return

	new_column_names = [column.get("name") for column in sync_default_columns(doc)]
	# a column the user hid is kept so it can come back; one whose value was deleted is dropped
	existing_columns = [
		column
		for column in parse_json(doc.kanban_columns or "[]")
		if column.get("name") in new_column_names or column.get("delete")
	]
	existing_column_names = [column.get("name") for column in existing_columns]
	for name in new_column_names:
		if name not in existing_column_names:
			existing_columns.append({"name": name, "delete": True})

	doc.kanban_columns = json.dumps(existing_columns)
	doc.save(ignore_permissions=True)
	return doc.kanban_columns


def clear_old_versions(days=14):
	from frappe.utils import add_days, now_datetime

	frappe.db.delete(
		"Version",
		{
			"ref_doctype": "CRM View Settings",
			"creation": ("<", add_days(now_datetime(), -days)),
		},
	)


def get_view_route_name(view):
	"""A generic doctype's views have no route name; they are found by their dt."""
	if view.doctype not in BUILT_IN_PAGE_DOCTYPES:
		return ""
	return view.route_name or get_route_name(view.doctype)


def get_route_name(doctype):
	# Example: "CRM Lead" -> "Leads"
	if doctype.startswith("CRM "):
		doctype = doctype[4:]

	if doctype[-1] != "s":
		doctype += "s"

	return doctype
