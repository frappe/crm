"""The layouts apps ship: `<app>/crm_pages/doctypes/<folder>/layouts.json`, `{"<part>": <layout>}`.

A part is a FormLayoutStore part (Details, Side Panel, Quick Entry, Required Fields, Grid Row, Inbox Panel); its layout
is what a CRM Fields Layout row holds. A site with no row of a part draws the app's layout.
"""

import copy
import json
import os

import frappe
from frappe import _

from crm.page_scripts.apps import PageApps, get_doctype_folder, get_path

FILE = "layouts.json"
# each part, and the CRM Fields Layout type a site keeps it as
STORED_TYPES = {
	"Details": "Data Fields",
	"Side Panel": "Side Panel",
	"Quick Entry": "Quick Entry",
	"Required Fields": "Required Fields",
	"Grid Row": "Grid Row",
	"Inbox Panel": "Inbox Panel",
}
# the parts drawn as a side panel's sections, with no tabs
PANEL_PARTS = ("Side Panel", "Inbox Panel")
# the Inbox's details panel: a lead's or a deal's own, else its Side Panel
INBOX_PANEL_DOCTYPES = ("CRM Lead", "CRM Deal")
# each layouts.json read, by path: ((mtime_ns, size), parts)
_files = {}


def has_part(doctype: str, part: str) -> bool:
	"""Whether a doctype keeps a layout of `part`: only a lead and a deal have an Inbox Panel."""
	return part != "Inbox Panel" or doctype in INBOX_PANEL_DOCTYPES


def check_part(doctype: str, part: str):
	if not has_part(doctype, part):
		frappe.throw(
			_("Only {0} have an {1} layout.").format(_(" and ").join(INBOX_PANEL_DOCTYPES), part),
			frappe.ValidationError,
		)


def get_app_layout(doctype: str, part: str) -> list | None:
	"""The layout the apps ship for a doctype's part, None when none ships one.

	Apps are read in layer order (the doctype's own app, then installed order); the last one whose
	file has the part wins. The caller gets its own copy.
	"""
	app = get_layout_app(doctype, part)
	if not app:
		return None
	return copy.deepcopy(read_layouts(get_layouts_path(app, doctype))[part])


def write_app_layout(doctype: str, part: str, layout: list, app: str | None = None) -> str:
	"""Write a part's layout into `app`'s file, else the app file that ships it, else the doctype's own app's.

	Developer mode and System Manager only. Other parts of the file stay. Returns the path written,
	from the app's repository, such as crm/crm_pages/doctypes/crm_deal/layouts.json.
	"""
	frappe.only_for("System Manager")
	if not frappe.conf.developer_mode:
		frappe.throw(_("Turn on developer mode to change the layouts an app ships."), frappe.PermissionError)
	if part not in STORED_TYPES:
		frappe.throw(_("{0} is not a layout part.").format(part), frappe.ValidationError)
	if not isinstance(layout, list):
		frappe.throw(_("A layout is a list of tabs or sections."), frappe.ValidationError)
	if not get_doctype_folder(doctype):
		frappe.throw(_("{0} cannot have a layouts file.").format(doctype), frappe.ValidationError)

	app = app or get_layout_app(doctype, part) or frappe.get_doctype_app(doctype)
	path = get_layouts_path(app, doctype)
	parts = {**read_layouts(path), part: layout}
	os.makedirs(os.path.dirname(path), exist_ok=True)
	with open(path, "w", encoding="utf-8") as file:  # nosemgrep: frappe-security-file-traversal
		file.write(frappe.as_json(parts) + "\n")
	return os.path.relpath(path, os.path.dirname(os.path.dirname(get_path(app))))


def get_layout_app(doctype: str, part: str) -> str | None:
	"""The app whose file supplies a doctype's part: the last layer app whose file has it."""
	for app in reversed(PageApps().get_layer_apps(doctype)):
		if part in read_layouts(get_layouts_path(app, doctype)):
			return app
	return None


def get_layouts_path(app: str, doctype: str) -> str:
	return get_path(app, "doctypes", get_doctype_folder(doctype), FILE)


def read_layouts(path: str) -> dict:
	"""A layouts.json's parts, {} without the file; parsed again only when the file changes."""
	try:
		stat = os.stat(path)
	except FileNotFoundError:
		return {}
	key = (stat.st_mtime_ns, stat.st_size)
	cached = _files.get(path)
	if cached and cached[0] == key:
		return cached[1]
	with open(path, encoding="utf-8") as file:  # nosemgrep: frappe-security-file-traversal
		try:
			parts = json.load(file)
		except json.JSONDecodeError as error:
			raise ValueError(f"{path} is not valid JSON: {error}") from error
	if not isinstance(parts, dict):
		raise ValueError(f'{path} must hold an object: {{"<part>": <layout>}}')
	_files[path] = (key, parts)
	return parts
