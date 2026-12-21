# Copyright (c) 2023, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt
import json

import frappe
from frappe.model.document import Document
from frappe.utils import parse_json

from crm.api.deprecation import moved_to
from crm.api.inbox.realtime import ITEM as INBOX_ITEM
from crm.api.inbox.realtime import clear_shared_views
from crm.api.lists import delete_view, save_view, set_default_view, ui
from crm.api.lists.views import ViewSaver, get_default_view_key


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
		type: DF.Literal["list", "group_by", "kanban", "cards"]
		user: DF.Link | None
	# end: auto-generated types

	def on_update(self):
		before = self.get_doc_before_save()
		if INBOX_ITEM in (self.dt, before and before.dt):
			clear_shared_views()

	def on_trash(self):
		"""A deleted view stops being anyone's default, so the next default in line applies."""
		if self.dt == INBOX_ITEM:
			clear_shared_views()
		if not self.dt:
			return
		key = get_default_view_key(self.dt)
		parents = frappe.get_all(
			"DefaultValue", filters={"defkey": key, "defvalue": str(self.name)}, pluck="parent"
		)
		for parent in parents:
			frappe.defaults.clear_default(key, parent=parent)


@frappe.whitelist()
@moved_to(save_view)
def create(view: dict):
	return save_old_view(view)


@frappe.whitelist()
@moved_to(save_view)
def update(view: dict):
	return save_old_view(view, frappe._dict(view).name)


@frappe.whitelist()
@moved_to(save_view)
def create_or_update_standard_view(view: dict):
	return save_old_view(view, is_standard=True)


@frappe.whitelist()
@moved_to(delete_view)
def delete(name: str | int):
	if frappe.db.exists("CRM View Settings", name):
		delete_view(name)


@frappe.whitelist()
@moved_to(save_view)
def public(name: str | int, value: bool | int):
	doctype = frappe.db.get_value("CRM View Settings", name, "dt")
	save_view(doctype, is_public=bool(value), is_pinned=False, name=name)


@frappe.whitelist()
@moved_to(save_view)
def pin(name: str | int, value: bool | int):
	doctype = frappe.db.get_value("CRM View Settings", name, "dt")
	save_view(doctype, is_pinned=bool(value), name=name)


@frappe.whitelist(methods=["POST"])
@moved_to(set_default_view)
def set_as_default(name: str | int | None = None, type: str | None = None, doctype: str | None = None):
	set_default_view(name, doctype, type)


@frappe.whitelist()
@moved_to(ui.fetch_and_update_kanban_columns)
def fetch_and_update_kanban_columns(name: str | int):
	columns = ui.fetch_and_update_kanban_columns(name)
	return None if columns is None else json.dumps(columns)


def save_old_view(view: dict, name=None, is_standard=False):
	"""Save a view from the old dict of JSON text, as save_view does; returns the saved document."""
	view = frappe._dict(view)
	# the old methods overwrote every JSON field: one left out was cleared
	values = {key: parse_json(view.get(key)) or empty() for key, empty in OLD_JSON_KEYS.items()}
	values.update({key: view.get(key) for key in OLD_PLAIN_KEYS})
	values["load_default_columns"] = view.load_default_columns or 0
	saver = ViewSaver(view.doctype, view.type, None if is_standard else name, is_standard)
	if is_standard:
		# the old standard save gave the default columns to a view sent without them
		saver.set_default_columns(values)
	return saver.save(values)


OLD_JSON_KEYS = {
	"filters": dict,
	"columns": list,
	"rows": list,
	"group_by_settings": dict,
	"kanban_columns": list,
	"kanban_fields": list,
}
OLD_PLAIN_KEYS = ("label", "icon", "order_by", "group_by_field", "column_field", "title_field", "route_name")
