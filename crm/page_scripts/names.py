import os
import re
from functools import cached_property

import frappe
from frappe.model import default_fields, optional_fields, table_fields

from crm.fcrm.doctype.crm_fields_layout.crm_fields_layout import get_fields_layout
from crm.page_scripts.apps import PageApps, get_doctype_folder, get_path
from crm.page_scripts.checker import CheckerUnavailable, run_checker
from crm.page_scripts.schema import PageSchema

PAGE_LAYOUTS = ("Data Fields", "Side Panel", "Quick Entry")
# the page file whose items a site script may patch, by view
PAGE_FILES = {"Form": "record.js", "List": "list.js"}


class SiteNames:
	"""The names a page script may use on this site for one doctype: fields, tables and Side Panel sections."""

	def __init__(self, schema: PageSchema):
		self.schema = schema
		self.meta = frappe.get_meta(schema.doctype)

	@property
	def tables(self) -> dict[str, str]:
		"""Each Table fieldname with its child doctype."""
		return {
			df.fieldname: df.options for df in self.meta.fields if df.fieldtype in table_fields and df.options
		}

	@property
	def page_tables(self) -> dict[str, str]:
		"""The Table fields a user edits on the page: those in one of the doctype's page layouts."""
		return {
			table: child
			for table, child in self.tables.items()
			if table in self.layout_fieldnames
			and not (self.meta.get_field(table).hidden or self.meta.get_field(table).read_only)
		}

	@property
	def layout_fieldnames(self) -> set[str]:
		"""The fieldnames the page draws, from its Data Fields, Side Panel and Quick Entry layouts."""
		return set().union(*self.layouts.values())

	@cached_property
	def layouts(self) -> dict[str, set[str]]:
		"""The fieldnames of each of the page's layouts."""
		return {layout: get_layout_fieldnames(self.schema.doctype, layout) for layout in PAGE_LAYOUTS}

	@property
	def fields(self) -> list[str]:
		"""Fieldnames, and `table.column` for each Table field, as the frontend's getDoctypeFields lists them."""
		names = [df.fieldname for df in self.meta.fields]
		for table, child in self.tables.items():
			names += [f"{table}.{df.fieldname}" for df in frappe.get_meta(child).fields]
		return names

	@property
	def doc_fields(self) -> list[str]:
		"""The names `page.doc` has: the doctype's fields and Frappe's own."""
		return [df.fieldname for df in self.meta.fields] + list(default_fields) + list(optional_fields)

	@property
	def panel_sections(self) -> list[str] | None:
		"""The Side Panel layout's section names, on a page whose sections come from it."""
		labels = self.panel_section_labels
		return None if labels is None else list(labels)

	@cached_property
	def panel_section_labels(self) -> dict[str, str] | None:
		"""Each Side Panel layout section's label by its name, on a page whose sections come from it."""
		dynamic = self.schema.get_dynamic("panelSections")
		if not dynamic:
			return None
		sections = frappe.get_attr(dynamic["source"])(self.schema.doctype)
		take = dynamic["take"]
		return {section[take]: section.get("label") or "" for section in sections if section.get(take)}

	def get_labels(self, key: str) -> dict[str, str]:
		"""The labels of `key`'s items whose name does not say it, such as a Side Panel section's."""
		if key != "panelSections":
			return {}
		labels = self.panel_section_labels or {}
		return {name: label for name, label in labels.items() if label and not is_named_by(name, label)}

	@cached_property
	def app_items(self) -> dict[str, list[str]]:
		"""The items the apps' page files add, by name: a site script may hide, order or patch them.

		On a record: the tabs, panel sections, quick actions and header actions of record.js. On a list:
		the row actions of list.js, as the runtime knows them (pageScripts/index.js).
		"""
		file = PAGE_FILES.get(self.schema.view)
		if not file:
			return {}
		items = {}
		for path in get_record_file_paths(self.schema.doctype, file):
			for key, names in read_app_items(path).items():
				items[key] = list(dict.fromkeys(items.get(key, []) + names))
		if self.schema.view == "List":
			return {"rowActions": items["rowActions"]} if items.get("rowActions") else {}
		return items

	@cached_property
	def app_actions(self) -> dict:
		"""Each action CRM's own record.js (header) or list.js (create, rowActions) gives: its form and what it calls."""
		path = get_page_file_path(
			self.schema.doctype, "record.js" if self.schema.view == "Form" else "list.js"
		)
		if self.schema.view not in ("Form", "List") or not path or not os.path.exists(path):
			return {}
		with open(path, encoding="utf-8") as file:  # nosemgrep: frappe-security-file-traversal
			source = file.read()
		try:
			return run_checker({"mode": "appActions", "source": source})
		except CheckerUnavailable:
			return {}

	def get_known_names(self) -> dict:
		"""The names the checker merges with the schema's built-in names, as the runtime does."""
		known = {"fields": self.fields, "added": self.app_items}
		if (sections := self.panel_sections) is not None:
			known["panelSections"] = sections
		return known

	def get_builtin_names(self, key: str) -> list[str]:
		names = self.schema.get_builtin_names(key)
		if key == "panelSections":
			names = names + (self.panel_sections or [])
		names = names + self.app_items.get(key, [])
		return list(dict.fromkeys(names))


def is_named_by(name: str, label: str) -> bool:
	"""Whether `name` reads as `label`, as `next_step` reads as "Next step"."""
	return re.sub(r"[^a-z0-9]", "", name.lower()) == re.sub(r"[^a-z0-9]", "", label.lower())


def get_record_file_paths(doctype: str, file: str = "record.js") -> list[str]:
	"""The installed apps' record.js (or another page `file`) for `doctype`, in layer order, as the frontend finds them (data/script.js)."""
	folder = get_doctype_folder(doctype)
	if not folder:
		return []
	paths = [get_path(app, "doctypes", folder, file) for app in PageApps().get_layer_apps(doctype)]
	return [path for path in paths if os.path.exists(path)]


def read_app_items(path: str) -> dict[str, list[str]]:
	with open(path, encoding="utf-8") as file:  # nosemgrep: frappe-security-file-traversal
		source = file.read()
	try:
		return run_checker({"mode": "appItems", "source": source})
	except CheckerUnavailable:
		return {}


def get_page_file_path(doctype: str, file: str) -> str | None:
	"""CRM's own page `file` (record.js, list.js) for `doctype`, as the frontend finds it (data/script.js)."""
	folder = get_doctype_folder(doctype)
	return get_path("crm", "doctypes", folder, file) if folder else None


def get_layout_fieldnames(doctype: str, layout: str) -> set[str]:
	names = set()
	for tab in get_fields_layout(doctype, layout):
		for section in tab.get("sections") or []:
			for column in section.get("columns") or []:
				names.update(field["fieldname"] for field in column.get("fields") or [])
	return names
