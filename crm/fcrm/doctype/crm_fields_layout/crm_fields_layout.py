# Copyright (c) 2024, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import json

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import random_string

from crm.fcrm.doctype.crm_fields_layout.quick_entry_layout import get_quick_entry_layout
from crm.fcrm.doctype.crm_fields_layout.side_panel import get_default_side_panel, get_side_panel_layout


class CRMFieldsLayout(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		dt: DF.Link | None
		layout: DF.Code | None
		type: DF.Literal["Quick Entry", "Side Panel", "Data Fields", "Grid Row", "Required Fields"]
	# end: auto-generated types

	pass


@frappe.whitelist(methods=["GET"])
def get_fields_layout(doctype: str, type: str, parent_doctype: str | None = None) -> list[dict]:
	"""Return a doctype's fields layout as tabs of sections, columns and fields.

	Each tab has name and sections; each section has columns, and each column has fields with
	the DocField's own keys. A field the user may only read comes with read_only, and one the
	user may not read with hidden. With no saved layout the doctype's default one is used.
	doctype: the DocType whose layout to return.
	type: "Quick Entry", "Side Panel", "Data Fields", "Grid Row" or "Required Fields".
	parent_doctype: the parent DocType when doctype is a child table, for its permissions.
	"""
	tabs = []
	layout = None

	if frappe.db.exists("CRM Fields Layout", {"dt": doctype, "type": type}):
		layout = frappe.get_doc("CRM Fields Layout", {"dt": doctype, "type": type})

	if layout and layout.layout:
		tabs = json.loads(layout.layout)

	if not tabs and type == "Quick Entry":
		tabs = get_quick_entry_layout(doctype)

	if not tabs and type == "Side Panel":
		tabs = get_default_side_panel(doctype)
	elif not tabs and type != "Required Fields":
		tabs = get_default_layout(doctype)

	has_tabs = False
	if isinstance(tabs, list) and len(tabs) > 0 and isinstance(tabs[0], dict):
		has_tabs = any("sections" in tab for tab in tabs)

	if not has_tabs:
		tabs = [{"name": "first_tab", "sections": tabs}]

	allowed_fields = []
	for tab in tabs:
		for section in tab.get("sections"):
			if "columns" not in section:
				continue
			for column in section.get("columns"):
				if not column.get("fields"):
					continue
				allowed_fields.extend(column.get("fields"))

	fields = frappe.get_meta(doctype).fields
	fields = {field.fieldname: field for field in fields if field.fieldname in allowed_fields}

	required_fields = []

	if type == "Required Fields":
		required_fields = [
			field for field in frappe.get_meta(doctype, False).fields if field.reqd and not field.default
		]

	for tab in tabs:
		for section in tab.get("sections"):
			if section.get("columns"):
				section["columns"] = [column for column in section.get("columns") if column]
			for column in section.get("columns") if section.get("columns") else []:
				resolved_fields = []
				for fieldname in column.get("fields") or []:
					field = fields.get(fieldname)
					if not field:
						continue

					field = field.as_dict()
					handle_perm_level_restrictions(field, doctype, parent_doctype)
					resolved_fields.append(field)

					# remove field from required_fields if it is already present
					if (
						type == "Required Fields"
						and field.reqd
						and any(f.get("fieldname") == field.get("fieldname") for f in required_fields)
					):
						required_fields = [
							f for f in required_fields if f.get("fieldname") != field.get("fieldname")
						]
				column["fields"] = resolved_fields

	if type == "Required Fields" and required_fields and tabs:
		tabs[-1].get("sections").append(
			{
				"label": "Required Fields",
				"name": "required_fields_section_" + str(random_string(4)),
				"opened": True,
				"hideLabel": True,
				"columns": [
					{
						"name": "required_fields_column_" + str(random_string(4)),
						"fields": [field.as_dict() for field in required_fields],
					}
				],
			}
		)

	return tabs or []


@frappe.whitelist(methods=["GET"])
def get_sidepanel_sections(doctype: str) -> list[dict]:
	"""Return the sections of a doctype's Side Panel layout, with their fields.

	Each section has name, label and columns; each column has fields with the DocField's own
	keys, read_only or hidden set by the user's permission levels.
	doctype: the DocType whose side panel to return.
	"""
	layout = get_side_panel_layout(doctype)

	not_allowed_fieldtypes = [
		"Tab Break",
		"Section Break",
		"Column Break",
	]

	fields = frappe.get_meta(doctype).fields
	fields = {field.fieldname: field for field in fields if field.fieldtype not in not_allowed_fieldtypes}

	for section in layout:
		section["name"] = section.get("name") or section.get("label")
		for column in section.get("columns") if section.get("columns") else []:
			resolved_fields = []
			for fieldname in column.get("fields") or []:
				field_obj = fields.get(fieldname)
				if not field_obj:
					continue

				field_obj = field_obj.as_dict()
				handle_perm_level_restrictions(field_obj, doctype)
				resolved_fields.append(get_field_obj(field_obj))
			column["fields"] = resolved_fields

	return layout


def handle_perm_level_restrictions(field, doctype, parent_doctype=None):
	if field.permlevel == 0:
		return
	field_has_write_access = field.permlevel in get_permlevel_access("write", doctype, parent_doctype)
	field_has_read_access = field.permlevel in get_permlevel_access("read", doctype, parent_doctype)

	if not field_has_write_access and field_has_read_access:
		field.read_only = 1
	if not field_has_read_access and not field_has_write_access:
		field.hidden = 1


def get_permlevel_access(permission_type="write", doctype=None, parent_doctype=None):
	allowed_permlevels = []
	roles = frappe.get_roles()

	meta = frappe.get_meta(doctype)

	if meta.istable and parent_doctype:
		meta = frappe.get_meta(parent_doctype)
	elif meta.istable and not parent_doctype:
		return [1, 0]

	for perm in meta.permissions:
		if perm.role in roles and perm.get(permission_type) and perm.permlevel not in allowed_permlevels:
			allowed_permlevels.append(perm.permlevel)

	return allowed_permlevels


def get_field_obj(field):
	field["placeholder"] = field.get("placeholder") or "Add " + field.label + "..."

	if field.fieldtype == "Link":
		field["placeholder"] = field.get("placeholder") or "Select " + field.label + "..."
	elif field.fieldtype == "Select" and field.options:
		field["placeholder"] = field.get("placeholder") or "Select " + field.label + "..."
		field["options"] = [{"label": _(option), "value": option} for option in field.options.split("\n")]

	if field.read_only:
		field["tooltip"] = "This field is read only and cannot be edited."

	return field


@frappe.whitelist(methods=["POST"])
def save_fields_layout(doctype: str, type: str, layout: str) -> str:
	"""Save a doctype's fields layout of one type, for every user.

	Returns the saved layout text. Needs write on CRM Fields Layout.
	doctype: the DocType whose layout to save.
	type: "Quick Entry", "Side Panel", "Data Fields", "Grid Row" or "Required Fields".
	layout: the layout as JSON text: a list of tabs, each with name and sections.
	"""
	if not frappe.has_permission("CRM Fields Layout", "write"):
		frappe.throw(_("Not permitted to modify fields layout"), frappe.PermissionError)

	if frappe.db.exists("CRM Fields Layout", {"dt": doctype, "type": type}):
		doc = frappe.get_doc("CRM Fields Layout", {"dt": doctype, "type": type})
	else:
		doc = frappe.new_doc("CRM Fields Layout")

	doc.update(
		{
			"dt": doctype,
			"type": type,
			"layout": layout,
		}
	)
	doc.save()

	return doc.layout


def get_default_layout(doctype: str):
	fields = frappe.get_meta(doctype).fields

	tabs = []

	if fields and fields[0].fieldtype != "Tab Break":
		sections = []
		if fields and fields[0].fieldtype != "Section Break":
			sections.append(
				{
					"name": "section_" + str(random_string(4)),
					"columns": [{"name": "column_" + str(random_string(4)), "fields": []}],
				}
			)
		tabs.append({"name": "tab_" + str(random_string(4)), "sections": sections})

	for field in fields:
		if field.fieldtype == "Tab Break":
			tabs.append(
				{
					"name": "tab_" + str(random_string(4)),
					"label": get_tab_label(field),
					"sections": [
						{
							"name": "section_" + str(random_string(4)),
							"columns": [{"name": "column_" + str(random_string(4)), "fields": []}],
						}
					],
				}
			)
		elif field.fieldtype == "Section Break":
			tabs[-1]["sections"].append(
				{
					"name": "section_" + str(random_string(4)),
					"columns": [{"name": "column_" + str(random_string(4)), "fields": []}],
				}
			)
		elif field.fieldtype == "Column Break":
			tabs[-1]["sections"][-1]["columns"].append(
				{"name": "column_" + str(random_string(4)), "fields": []}
			)
		else:
			tabs[-1]["sections"][-1]["columns"][-1]["fields"].append(field.fieldname)

	return label_default_tabs(tabs)


def get_tab_label(field) -> str:
	"""A Tab Break's label, else one made from its fieldname, else "Details". Untranslated: the page translates it."""
	from_fieldname = (field.fieldname or "").replace("_", " ").strip().title()
	return field.label or from_fieldname or "Details"


def label_default_tabs(tabs: list[dict]) -> list[dict]:
	"""Name each tab after its Tab Break, and the leading tab without one "Details", as Desk does.

	Labels are untranslated: the page translates them. A lone tab stays unnamed, so a record page
	draws no tab row for it.
	"""
	if len(tabs) == 1:
		tabs[0].pop("label", None)
	elif tabs and not tabs[0].get("label"):
		tabs[0]["label"] = "Details"
	return tabs
