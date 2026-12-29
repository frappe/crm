import json

import frappe
from frappe import _
from frappe.utils import add_days, now_datetime, parse_json

from crm.api.generic_pages import BUILT_IN_PAGE_DOCTYPES, check_doctype_opens
from crm.api.lists.defaults import get_default_list_columns
from crm.api.lists.query import get_link_column_names
from crm.api.lists.view_defaults import get_standard_view_defaults

VIEW_TYPE_LABELS = {"list": "List", "group_by": "Group By", "kanban": "Kanban", "cards": "Cards"}
JSON_FIELDS = ("filters", "columns", "rows", "kanban_columns", "kanban_fields", "group_by_settings")
# a new view stores these as empty JSON, never as no value
NEW_VIEW_EMPTY_VALUES = {"filters": dict, "columns": list, "kanban_columns": list, "kanban_fields": list}
SAVED_VIEW_KEYS = ("name", "label", "dt", "type", "public", "pinned", "is_standard")
# pages that are not a doctype's list but keep saved views of one
PAGE_ROUTE_NAMES = {"CRM Inbox Item": "Inbox"}


def get_views(doctype: str | None) -> list[dict]:
	"""The saved views the user can see, each with is_default for the user's default view of its DocType.

	The user must read CRM View Settings and, with a doctype, be able to open it in CRM. With
	no doctype, views of doctypes the user cannot read are left out.
	"""
	frappe.has_permission("CRM View Settings", "read", throw=True)
	if doctype and doctype not in PAGE_ROUTE_NAMES:
		check_doctype_opens(doctype)
	query = frappe.qb.get_query(
		"CRM View Settings",
		fields=["*"],
		filters={"dt": doctype} if doctype else None,
		or_filters=get_visibility_filters(frappe.session.user),
	)
	views = query.run(as_dict=True)
	if not doctype:
		hidden = {dt for dt in {view.dt for view in views if view.dt} if not is_readable_doctype(dt)}
		views = [view for view in views if view.dt not in hidden]
	defaults = {dt: get_default_view_name(dt) for dt in {view.dt for view in views if view.dt}}
	for view in views:
		view.is_default = int(str(view.name) == defaults.get(view.dt))
	return views


def is_readable_doctype(doctype: str) -> bool:
	# such a page checks access itself, its doctype is closed to CRM users
	if doctype in PAGE_ROUTE_NAMES:
		return True
	return bool(frappe.db.exists("DocType", doctype, cache=True)) and frappe.has_permission(doctype, "read")


class ViewSaver:
	"""Creates or updates one CRM View Settings row from typed values.

	On an update, a value left as None keeps the saved one. A new view gets the doctype's default
	columns, rows and kanban columns where none are given; a new standard view also gets its sort,
	group by and kanban field.
	"""

	def __init__(self, doctype: str, view_type: str | None = None, name=None, is_standard: bool = False):
		self.doctype = doctype
		self.is_standard = is_standard
		self.view_type = view_type or "list"
		self.doc = self.get_doc(name)
		self.view_type = view_type or self.doc.type or "list"

	def get_doc(self, name):
		if self.is_standard:
			name = frappe.db.exists("CRM View Settings", self.standard_view_filters)
		if not name:
			return frappe.new_doc("CRM View Settings")
		doc = frappe.get_doc("CRM View Settings", name)
		check_permission(doc)
		if doc.dt != self.doctype:
			frappe.throw(_("View {0} is not a view of {1}").format(name, self.doctype))
		return doc

	@property
	def standard_view_filters(self) -> dict:
		return {"dt": self.doctype, "type": self.view_type, "is_standard": 1, "user": frappe.session.user}

	def save(self, values: dict, is_public: bool | None = None, is_pinned: bool | None = None):
		values = {key: value for key, value in values.items() if value is not None}
		if self.doc.is_new():
			self.set_new_view_values(values)
		self.set_rows(values)
		values["type"] = self.view_type
		if "columns" in values:
			# columns given are the view's own, not the doctype's defaults
			values.setdefault("load_default_columns", 0)
		for key, value in values.items():
			self.doc.set(key, dump_json(key, value) if key in JSON_FIELDS else value)
		self.doc.route_name = get_view_route_name(
			self.doctype, values.get("route_name") or self.doc.route_name
		)
		set_sharing(self.doc, is_public, is_pinned)
		self.doc.save()
		return self.doc

	def set_new_view_values(self, values: dict):
		label = values.get("label") or (self.is_standard and VIEW_TYPE_LABELS.get(self.view_type))
		if not label:
			frappe.throw(_("Give the view a label"))
		values["label"] = label
		self.doc.name = label
		self.doc.update({"dt": self.doctype, "user": frappe.session.user, "is_standard": self.is_standard})
		if self.is_standard:
			for key, value in get_standard_view_defaults(self.doctype).items():
				values.setdefault(key, value)
		for key, empty in NEW_VIEW_EMPTY_VALUES.items():
			values.setdefault(key, empty())
		self.set_default_columns(values)

	def set_default_columns(self, values: dict):
		"""Give the doctype's default kanban columns, or list columns, where the values have none."""
		if self.view_type == "kanban" and not values.get("kanban_columns"):
			column_field = values.get("column_field") or self.doc.column_field
			values["kanban_columns"] = get_default_kanban_columns(self.doctype, column_field)
		elif self.view_type != "kanban" and not values.get("columns"):
			values["columns"] = get_default_list_columns(self.doctype, self.view_type)[0] or []

	def set_rows(self, values: dict):
		"""The fields a view fetches: those given, else the name and its columns, plus the default rows."""
		if "rows" not in values and "columns" not in values and not self.doc.is_new():
			return
		rows = values.get("rows") or ["name", *[column.get("key") for column in values.get("columns") or []]]
		default_rows = get_default_list_columns(self.doctype, self.view_type)[1] or []
		values["rows"] = list(dict.fromkeys([*rows, *default_rows]))


def dump_json(key: str, value):
	# no grouping is stored as no value, so a list with none opens ungrouped
	if key == "group_by_settings" and not value:
		return None
	return json.dumps(value)


def set_sharing(doc, is_public: bool | None, is_pinned: bool | None):
	"""Make a view public or private, and pin or unpin it; only a manager changes public."""
	if is_public is not None and bool(is_public) != bool(doc.public):
		if doc.is_standard:
			frappe.throw(_("A standard view is always private"))
		if not is_view_manager():
			frappe.throw(_("Only a Sales Manager can make a view public or private"), frappe.PermissionError)
		doc.public = bool(is_public)
		# a public view is no one's; a manager who makes it private owns it
		doc.user = "" if is_public else frappe.session.user
	if is_pinned is not None:
		doc.pinned = bool(is_pinned)


def delete_view(name: str | int):
	"""Delete a saved view its user, or a manager, may edit."""
	check_permission(frappe.get_doc("CRM View Settings", name))
	frappe.delete_doc("CRM View Settings", name)


def set_default_view(name: str | int | None, doctype: str | None, view_type: str | None) -> dict:
	"""Make a view the user's default view of its DocType; a standard view is made when missing.

	Returns {name, dt}: the view and its DocType."""
	frappe.has_permission("CRM View Settings", "read", throw=True)
	if name:
		doctype = get_visible_view_doctype(name)
	elif not doctype:
		frappe.throw(_("Give a view name or a DocType"))
	else:
		name = get_standard_view_name(doctype, view_type or "list")
	frappe.defaults.set_user_default(get_default_view_key(doctype), name)
	return {"name": name, "dt": doctype}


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


def is_view_manager() -> bool:
	return frappe.session.user == "Administrator" or "Sales Manager" in frappe.get_roles()


def get_visibility_filters(user: str | None) -> dict:
	"""The `or_filters` that pick the saved views `user` may see: every public view and the user's
	own. Only `public` makes a view public: a public view's `user` does not narrow it, and a view
	that is not public and has no user is no one's. With no user, public views only."""
	if not user:
		return {"public": 1}
	return {"public": 1, "user": user}


def get_default_kanban_columns(doctype: str, column_field: str | None) -> list[dict]:
	"""A kanban view's columns: the Select options or the linked records of its column field."""
	field = frappe.get_meta(doctype).get_field(column_field) if column_field else None
	if not field:
		return []
	if field.fieldtype == "Link":
		return get_link_column_names(doctype, field.options, field.fieldname)
	if field.fieldtype == "Select":
		return [{"name": option} for option in field.options.split("\n")]
	return []


def add_new_kanban_columns(name: str | int) -> list[dict] | None:
	"""Add the column field's new values to a kanban view as hidden columns; None for other views."""
	doc = frappe.get_doc("CRM View Settings", name)
	check_permission(doc)
	if doc.type != "kanban":
		return None

	columns = parse_json(doc.kanban_columns or "[]")
	names = [column.get("name") for column in columns]
	for column in get_default_kanban_columns(doc.dt, doc.column_field):
		if column.get("name") not in names:
			columns.append({"name": column.get("name"), "delete": True})

	doc.kanban_columns = json.dumps(columns)
	doc.save()
	return columns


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
	saver = ViewSaver(doctype, view_type, is_standard=True)
	return saver.doc.name if not saver.doc.is_new() else saver.save({}).name


def get_saved_view_row(doc) -> dict:
	"""The keys that name a saved view and say who sees it."""
	return {key: doc.get(key) for key in SAVED_VIEW_KEYS}


def get_view_route_name(doctype: str, route_name: str | None = None) -> str:
	"""A generic doctype's views have no route name; they are found by their dt."""
	if doctype in PAGE_ROUTE_NAMES:
		return PAGE_ROUTE_NAMES[doctype]
	if doctype not in BUILT_IN_PAGE_DOCTYPES:
		return ""
	return route_name or get_route_name(doctype)


def get_route_name(doctype):
	# Example: "CRM Lead" -> "Leads", "FCRM Note" -> "Notes"
	for prefix in ("CRM ", "FCRM "):
		doctype = doctype.removeprefix(prefix)

	if doctype[-1] != "s":
		doctype += "s"

	return doctype


def clear_old_versions(days=14):
	frappe.db.delete(
		"Version",
		{
			"ref_doctype": "CRM View Settings",
			"creation": ("<", add_days(now_datetime(), -days)),
		},
	)
