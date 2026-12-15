"""The one place that knows where a form part's layout is kept: CRM Fields Layout, for now.

A part's layout goes in and out as plain sections, the same for every store:
`{name, label, tab, collapsed, collapsible, hidden, depends_on, columns: [{name, label, fields: [fieldname]}]}`.
`tab` names the Details tab a section is on; `collapsed` is the Side Panel's "Starts collapsed";
`hidden` hides the section on every record; `depends_on` shows it only while the condition holds
(`eval:doc.status == "Won"`, as a field's);
`collapsible` is read only, for drawing; a section without the key is collapsible, as FormLayoutSection draws it.
"""

import json

import frappe
from frappe import _
from frappe.utils import random_string

from crm.api.record.fields_layout import get_default_layout
from crm.fcrm.doctype.crm_fields_layout.quick_entry_layout import get_quick_entry_layout
from crm.fcrm.doctype.crm_fields_layout.side_panel import get_default_side_panel
from crm.install import SHIPPED_LAYOUTS

STORED_TYPES = {
	"Details": "Data Fields",
	"Side Panel": "Side Panel",
	"Quick Entry": "Quick Entry",
	"Required Fields": "Required Fields",
	"Grid Row": "Grid Row",
}


class FormLayoutStore:
	"""A doctype's layout of one part: Details, Side Panel, Quick Entry, Required Fields, or a
	child doctype's Grid Row (one layout for every record type whose table uses it)."""

	def __init__(self, doctype: str, part: str):
		self.doctype = doctype
		self.part = part
		self.type = STORED_TYPES[part]

	@property
	def saved(self) -> list | None:
		"""The stored layout as kept, or None when there is none."""
		layouts = frappe.get_all(
			"CRM Fields Layout", filters={"dt": self.doctype, "type": self.type}, pluck="layout", limit=1
		)
		return json.loads(layouts[0]) if layouts and layouts[0] else None

	@property
	def default(self) -> list:
		"""The layout get_fields_layout falls back to when none is saved."""
		if self.part == "Side Panel":
			return get_default_side_panel(self.doctype)
		if self.part == "Quick Entry":
			return self.shipped or get_quick_entry_layout(self.doctype) or get_default_layout(self.doctype)
		if self.part == "Required Fields":
			return get_required_fields_layout(self.doctype)
		return get_default_layout(self.doctype)

	@property
	def shipped(self) -> list | None:
		"""The layout CRM ships for this part (install.py), which Reset puts back, or None when it ships none."""
		layout = SHIPPED_LAYOUTS.get(self.type, {}).get(f"{self.doctype}-{self.type}")
		return json.loads(layout["layout"]) if layout else None

	@property
	def shown_default(self) -> list:
		"""The default as the desktop record page shows it: no Side Panel field sections until a layout
		is saved (see get_side_panel_layout)."""
		return [] if self.part == "Side Panel" else self.default

	@property
	def reset_layout(self) -> list:
		"""What Reset puts back: the layout CRM ships, else what the page draws with no saved layout."""
		return self.shipped or self.shown_default

	def get_layout(self, default: bool = False) -> dict:
		"""`{tabs, sections, is_default}`: the saved layout, else what the page draws with none saved;
		with `default`, what Reset puts back."""
		saved = None if default else self.saved
		stored = self.reset_layout if default else saved or self.shown_default
		tabs = self.get_tabs(stored)
		sections = [to_section(section, tab["name"]) for tab in tabs for section in tab.pop("sections")]
		return {
			"tabs": tabs if self.part != "Side Panel" else [],
			"sections": sections,
			"is_default": not saved,
		}

	def save(self, sections: list[dict], tabs: list[dict] | None = None):
		"""Store `sections`; a form part's go into `tabs` ([{name, label}], in that order), else into
		the tabs it has. Keys this store does not edit stay as they were."""
		stored = self.saved or self.shipped or self.default
		stored_tabs = self.get_tabs(stored)
		kept = {section.get("name"): section for tab in stored_tabs for section in tab["sections"]}
		merged = [from_section(section, kept.get(section.get("name")), self.part) for section in sections]
		if self.part == "Side Panel":
			layout = with_other_sections(merged, stored)
		else:
			kept_tabs = {tab["name"]: tab for tab in stored_tabs}
			given = stored_tabs if tabs is None else tabs
			tabs = [from_tab(tab, kept_tabs.get(tab.get("name"))) for tab in given]
			layout = to_tabs([section.get("tab") for section in sections], merged, tabs)
		self.write(json.dumps(layout))

	def is_changed(self, stored: list) -> bool:
		"""Whether `stored` draws other than the layout Reset puts back; generated names do not count."""
		return get_shape(self.get_tabs(stored)) != get_shape(self.get_tabs(self.reset_layout))

	def reset(self):
		if shipped := self.shipped:
			self.write(json.dumps(shipped))
			return
		if name := frappe.db.exists("CRM Fields Layout", {"dt": self.doctype, "type": self.type}):
			frappe.delete_doc("CRM Fields Layout", name)

	def write(self, layout: str):
		filters = {"dt": self.doctype, "type": self.type}
		if name := frappe.db.exists("CRM Fields Layout", filters):
			doc = frappe.get_doc("CRM Fields Layout", name)
		else:
			doc = frappe.new_doc("CRM Fields Layout")
			doc.update(filters)
		doc.layout = layout
		doc.save()

	def get_tabs(self, stored: list) -> list[dict]:
		"""The stored layout as tabs of sections; the Side Panel's are its field sections, in one tab."""
		if self.part == "Side Panel":
			return [{"name": "", "sections": [s for s in stored if "columns" in s]}]
		if stored and "sections" in stored[0]:
			return [{**tab, "sections": list(tab["sections"])} for tab in stored]
		return [{"name": "tab_" + random_string(4), "sections": list(stored)}]


def remove_field_from_layouts(doctype: str, fieldname: str) -> list[str]:
	"""Take a field off every CRM Fields Layout of a doctype; return the layout types it was on."""
	types = []
	for name, type, layout in frappe.get_all(
		"CRM Fields Layout", filters={"dt": doctype}, fields=["name", "type", "layout"], as_list=True
	):
		stored = json.loads(layout or "[]")
		if without_field(stored, fieldname):
			doc = frappe.get_doc("CRM Fields Layout", name)
			doc.layout = json.dumps(stored)
			doc.save()
			types.append(type)
	return types


def without_field(node, fieldname: str) -> bool:
	"""Drop `fieldname` from every `fields` list in a stored layout, in place, whatever its shape; True when it was there."""
	if isinstance(node, list):
		return any([without_field(item, fieldname) for item in node])
	if not isinstance(node, dict):
		return False
	found = False
	if isinstance(node.get("fields"), list):
		kept = [field for field in node["fields"] if field_name(field) != fieldname]
		found = len(kept) != len(node["fields"])
		node["fields"] = kept
	return any([found, *(without_field(value, fieldname) for key, value in node.items() if key != "fields")])


def field_name(field) -> str | None:
	return field.get("fieldname") if isinstance(field, dict) else field


def get_required_fields_layout(doctype: str) -> list[dict]:
	"""What get_fields_layout asks with no saved Required Fields layout: each required field with no default."""
	fieldnames = [
		field.fieldname for field in frappe.get_meta(doctype).fields if field.reqd and not field.default
	]
	if not fieldnames:
		return []
	return [
		{
			"name": "required_fields_section",
			"columns": [{"name": "required_fields_column", "fields": fieldnames}],
		}
	]


def get_shape(tabs: list[dict]) -> list:
	"""What tabs of sections draw: labels, visibility and each column's fields, without names."""
	return [
		[tab.get("label") or "", [get_section_shape(section) for section in tab["sections"]]] for tab in tabs
	]


def get_section_shape(section: dict) -> list:
	drawn = to_section(section, "")
	columns = [column["fields"] for column in drawn["columns"]]
	return [drawn["label"], drawn["collapsed"], drawn["hidden"], drawn["depends_on"], columns]


def to_section(section: dict, tab: str) -> dict:
	return {
		"name": section.get("name") or "section_" + random_string(4),
		"label": section.get("label") or "",
		"tab": tab,
		"collapsed": section.get("opened") is False,
		"collapsible": section.get("collapsible") is not False,
		"hidden": bool(section.get("hidden")),
		"depends_on": section.get("depends_on") or "",
		"columns": [to_column(column) for column in section.get("columns") or []] or [new_column()],
	}


def to_column(column: dict) -> dict:
	fields = [
		field.get("fieldname") if isinstance(field, dict) else field for field in column.get("fields") or []
	]
	return {
		"name": column.get("name") or "column_" + random_string(4),
		"label": column.get("label") or "",
		"fields": [fieldname for fieldname in fields if fieldname],
	}


def new_column() -> dict:
	return {"name": "column_" + random_string(4), "label": "", "fields": []}


def from_section(section: dict, kept: dict | None, part: str) -> dict:
	"""A section as CRM Fields Layout keeps it; keys this store does not edit stay as they were."""
	kept = kept or {}
	kept_columns = {column.get("name"): column for column in kept.get("columns") or []}
	stored = {
		**kept,
		"name": section.get("name") or "section_" + random_string(4),
		"label": section.get("label") or "",
		"columns": [
			from_column(column, kept_columns.get(column.get("name"))) for column in section["columns"]
		],
	}
	set_visibility(stored, section)
	if part == "Side Panel":
		stored["opened"] = not section.get("collapsed")
	elif stored["label"] != kept.get("label", ""):
		stored["hideLabel"] = not stored["label"]
	return stored


def set_visibility(stored: dict, section: dict):
	"""`hidden` and `depends_on` as given; a key left out stays as it was, an empty one is dropped."""
	if "hidden" in section:
		if section["hidden"]:
			stored["hidden"] = True
		else:
			stored.pop("hidden", None)
	if "depends_on" in section:
		if section["depends_on"]:
			stored["depends_on"] = section["depends_on"]
		else:
			stored.pop("depends_on", None)


def from_column(column: dict, kept: dict | None) -> dict:
	stored = {**(kept or {}), "name": column.get("name") or "column_" + random_string(4)}
	stored["fields"] = list(column.get("fields") or [])
	if column.get("label"):
		stored["label"] = column["label"]
	else:
		stored.pop("label", None)
	return stored


def from_tab(tab: dict, kept: dict | None) -> dict:
	"""A tab as CRM Fields Layout keeps it, without its sections; keys this store does not edit stay."""
	stored = {key: value for key, value in (kept or {}).items() if key != "sections"}
	stored["name"] = tab.get("name") or "tab_" + random_string(4)
	if tab.get("label"):
		stored["label"] = tab["label"]
	else:
		stored.pop("label", None)
	return stored


def to_tabs(tab_names: list, sections: list[dict], tabs: list[dict]) -> list[dict]:
	"""Sections into their tabs, the tabs in the order given; a tab with no sections stays.

	A section on an unknown tab joins the tab of the section before it, or the first tab.
	"""
	names = [tab["name"] for tab in tabs]
	if len(set(names)) != len(names):
		frappe.throw(_("Two tabs have the same name."), frappe.ValidationError)
	result = [{**tab, "sections": []} for tab in tabs] or [
		{"name": "tab_" + random_string(4), "sections": []}
	]
	by_name = {tab["name"]: tab for tab in result}
	into = result[0]
	for tab_name, section in zip(tab_names, sections, strict=True):
		into = by_name.get(tab_name, into)
		into["sections"].append(section)
	return result


def with_other_sections(field_sections: list[dict], stored: list[dict]) -> list[dict]:
	"""The Side Panel's field sections, with its other sections (such as Contacts) kept in their places."""
	layout = list(field_sections)
	for index, section in enumerate(stored):
		if "columns" not in section:
			layout.insert(min(index, len(layout)), section)
	return layout
