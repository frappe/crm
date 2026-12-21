"""A form part's layout as the Customize dialog edits it: the site's row (site_layout.py), else the
layout the app ships (app_layout.py), else what the page draws with neither.

A part's layout goes in and out as plain sections, the same for every store:
`{name, label, tab, collapsed, collapsible, hidden, depends_on, columns: [{name, label, fields: [fieldname]}]}`.
`tab` names the Details tab a section is on; `collapsed` is a panel's "Starts collapsed";
`hidden` hides the section on every record; `depends_on` shows it only while the condition holds
(`eval:doc.status == "Won"`, as a field's);
`collapsible` is read only, for drawing; a section without the key is collapsible, as FormLayoutSection draws it.
An Inbox Panel's built-in blocks (side_panel.py with_blocks) go among its sections as `{name, label, block: true, hidden}`.
"""

import json

import frappe
from frappe import _
from frappe.utils import random_string

from crm.api.record.fields_layout import get_default_layout
from crm.fcrm.doctype.crm_fields_layout.quick_entry_layout import get_quick_entry_layout
from crm.fcrm.doctype.crm_fields_layout.side_panel import (
	check_blocks,
	from_block,
	get_default_side_panel,
	get_inbox_panel_fallback,
	with_blocks,
)
from crm.form_layout.app_layout import PANEL_PARTS, STORED_TYPES, get_app_layout
from crm.form_layout.site_layout import (
	delete_site_layout,
	get_site_layout,
	get_site_layouts,
	set_site_layout,
)


class FormLayoutStore:
	"""A doctype's layout of one part: Details, Side Panel, Quick Entry, Required Fields, a lead's or a
	deal's Inbox Panel, or a child doctype's Grid Row (one layout for every record type whose table uses it)."""

	def __init__(self, doctype: str, part: str):
		self.doctype = doctype
		self.part = part
		self.type = STORED_TYPES[part]

	@property
	def is_panel(self) -> bool:
		"""A panel's part (Side Panel, Inbox Panel) is a list of sections, with no tabs."""
		return self.part in PANEL_PARTS

	@property
	def saved(self) -> list | None:
		"""The site's own layout, or None when it has none."""
		return get_site_layout(self.doctype, self.part)

	@property
	def default(self) -> list:
		"""The layout get_fields_layout falls back to when none is saved."""
		if self.part == "Side Panel":
			return get_default_side_panel(self.doctype)
		if self.part == "Inbox Panel":
			return get_inbox_panel_fallback(self.doctype)
		if self.part == "Quick Entry":
			return self.shipped or get_quick_entry_layout(self.doctype) or get_default_layout(self.doctype)
		if self.part == "Required Fields":
			return get_required_fields_layout(self.doctype)
		return get_default_layout(self.doctype)

	@property
	def shipped(self) -> list | None:
		"""The layout an app ships for this part (layouts.json), which Reset puts back, or None."""
		return get_app_layout(self.doctype, self.part)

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
		"""`{tabs, sections, is_default}`: the site's layout, else what Reset puts back; with `default`,
		what Reset puts back. `is_default` is true when the site has no layout of its own."""
		saved = None if default else self.saved
		stored = saved or self.reset_layout
		tabs = self.get_tabs(stored)
		sections = [to_section(section, tab["name"]) for tab in tabs for section in tab.pop("sections")]
		return {
			"tabs": [] if self.is_panel else tabs,
			"sections": sections,
			"is_default": not saved,
		}

	def save(self, sections: list[dict], tabs: list[dict] | None = None) -> str | None:
		"""Store `sections`; a form part's go into `tabs` ([{name, label}], in that order), else into
		the tabs it has. Keys this store does not edit stay as they were. Returns the file written, if any."""
		check_blocks(self.doctype, self.part, sections)
		stored = self.saved or self.shipped or self.default
		stored_tabs = self.get_tabs(stored)
		kept = {section.get("name"): section for tab in stored_tabs for section in tab["sections"]}
		merged = [
			from_block(section)
			if section.get("block")
			else from_section(section, kept.get(section.get("name")), self.part)
			for section in sections
		]
		if self.is_panel:
			layout = with_other_sections(merged, stored)
		else:
			kept_tabs = {tab["name"]: tab for tab in stored_tabs}
			given = stored_tabs if tabs is None else tabs
			tabs = [from_tab(tab, kept_tabs.get(tab.get("name"))) for tab in given]
			layout = to_tabs([section.get("tab") for section in sections], merged, tabs)
		if self.part == "Inbox Panel" and not self.saved and not self.is_changed(layout):
			# a row that only copies the Side Panel would stop it following the Side Panel's changes
			return None
		return self.write(json.dumps(layout))

	def is_changed(self, stored: list) -> bool:
		"""Whether `stored` draws other than the layout Reset puts back; generated names do not count."""
		return get_shape(self.get_tabs(stored)) != get_shape(self.get_tabs(self.reset_layout))

	def reset(self):
		"""Drop the site's layout: the app's, else the default, draws."""
		delete_site_layout(self.doctype, self.part)

	def write(self, layout: str) -> str | None:
		set_site_layout(self.doctype, self.part, json.loads(layout))

	def get_tabs(self, stored: list) -> list[dict]:
		"""The stored layout as tabs of sections; a panel's are its field sections, in one tab, and the
		Inbox Panel's built-in blocks among them."""
		if self.part == "Inbox Panel":
			return [{"name": "", "sections": with_blocks(self.doctype, stored)}]
		if self.is_panel:
			return [{"name": "", "sections": [s for s in stored if "columns" in s]}]
		if stored and "sections" in stored[0]:
			return [{**tab, "sections": list(tab["sections"])} for tab in stored]
		return [{"name": "tab_" + random_string(4), "sections": list(stored)}]


def remove_field_from_layouts(doctype: str, fieldname: str) -> list[str]:
	"""Take a field off every CRM Fields Layout of a doctype; return the layout types it was on."""
	types = []
	for _doctype, part, stored in get_site_layouts(doctype):
		if without_field(stored, fieldname):
			set_site_layout(doctype, part, stored)
			types.append(STORED_TYPES[part])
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
	if section.get("block"):
		return [section["name"], section["hidden"]]
	drawn = to_section(section, "")
	columns = [column["fields"] for column in drawn["columns"]]
	return [drawn["label"], drawn["collapsed"], drawn["hidden"], drawn["depends_on"], columns]


def to_section(section: dict, tab: str) -> dict:
	if section.get("block"):
		return dict(section)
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
	if part in PANEL_PARTS:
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


def with_other_sections(sections: list[dict], stored: list[dict]) -> list[dict]:
	"""A panel's sections as given, with its other stored sections (such as Contacts) not given kept in their places."""
	layout = list(sections)
	given = {section.get("name") for section in sections}
	for index, section in enumerate(stored):
		if "columns" not in section and section.get("name") not in given:
			layout.insert(min(index, len(layout)), section)
	return layout
