import json
import os
import re
from functools import cached_property

import frappe
from frappe.desk.utils import slug

from crm.page_scripts.checker import CheckerUnavailable, run_checker

FOLDER = "crm_pages"
# the context lists at most this many app commands
MAX_COMMANDS = 20
# views.json keys whose items are named: a later layer adds names and replaces a name it repeats
NAMED_VIEWS_KEYS = ("tabs", "panelSections")
# views.json keys that may name a page file, doctypes/<folder>/pages/<name>.js (frontend/src/pageFiles/pages.js)
PAGE_KEYS = ("record", "list", "body")
# each commands.js's declarations, by path, with the modified time they were read at
_declarations = {}


class PageApps:
	"""The installed apps that have a `crm_pages` folder, in installed order, and what their folders hold.

	CRM's build collects every bench app's folder; on a site only the installed apps' files count.
	"""

	@cached_property
	def apps(self) -> list[str]:
		return [app for app in frappe.get_installed_apps() if has_folder(app)]

	@cached_property
	def other_apps(self) -> list[str]:
		"""The bench's apps with a `crm_pages` folder that this site has not installed."""
		return [app for app in frappe.get_all_apps() if app not in self.apps and has_folder(app)]

	def get_owner(self, doctype: str) -> str | None:
		"""The app that owns `doctype`, or None when the site has no such doctype."""
		if not frappe.db.exists("DocType", doctype):
			return None
		return frappe.get_doctype_app(doctype)

	def get_layer_apps(self, doctype: str) -> list[str]:
		"""The apps with a folder for `doctype`, in layer order: its owner, then the others in installed order."""
		folder = get_doctype_folder(doctype)
		apps = [app for app in self.apps if folder and os.path.isdir(get_path(app, "doctypes", folder))]
		owner = self.get_owner(doctype)
		return sorted(apps, key=lambda app: app != owner)

	def get_owners(self) -> dict[str, str]:
		"""The owner of each doctype folder an app other than CRM has, by folder, for the frontend's layer order."""
		# crm.api's package imports the record readers, which read app layouts through this module
		from crm.api.generic_pages import get_doctype_slugs

		slugs = get_doctype_slugs()
		owners = {}
		for app in self.apps:
			if app == "crm":
				continue
			doctypes = get_path(app, "doctypes")
			for folder in sorted(os.listdir(doctypes)) if os.path.isdir(doctypes) else []:
				if doctype := slugs.get(slug(folder.replace("_", " "))):
					owners[folder] = frappe.get_doctype_app(doctype)
		return owners

	def get_boot(self) -> dict:
		"""What the frontend needs to pick the files of this site: the apps in installed order, and owners."""
		return {"apps": self.apps, "owners": self.get_owners()}

	def get_commands(self, view: str | None = None) -> dict[str, dict]:
		"""Each installed app's commands, `{app: {name: {args, doc, views?}}}`; with `view`, those that work on it."""
		commands = {}
		for app in self.apps:
			declared = read_declarations(get_path(app, "commands.js"))
			if view:
				declared = {
					name: command
					for name, command in declared.items()
					if view in command.get("views", [view])
				}
			if declared:
				commands[app] = declared
		return commands

	def get_views(self, doctype: str) -> dict:
		"""`doctype`'s views.json, merged from each layer app's file in layer order ({} without one)."""
		folder = get_doctype_folder(doctype)
		return merge_views(
			[
				read_views(get_path(app, "doctypes", folder, "views.json"))
				for app in self.get_layer_apps(doctype)
			]
		)

	def get_page_files(self, doctype: str) -> dict[str, list[str]]:
		"""For each page key `doctype`'s views.json sets, the page files of the app whose layer sets it last.

		The frontend draws that app's `pages/<name>.js`, so the checker looks for the name there.
		"""
		folder = get_doctype_folder(doctype)
		pages = {}
		for app in self.get_layer_apps(doctype):
			views = read_views(get_path(app, "doctypes", folder, "views.json"))
			for key in PAGE_KEYS:
				if key in views:
					pages[key] = list_page_files(get_path(app, "doctypes", folder, "pages"))
		return pages


def list_page_files(folder: str) -> list[str]:
	"""The page names in a doctype folder's `pages` folder: `doctype` for pages/doctype.js."""
	if not os.path.isdir(folder):
		return []
	return sorted(name.removesuffix(".js") for name in os.listdir(folder) if name.endswith(".js"))


def merge_views(layers: list[dict]) -> dict:
	"""One views.json from layers, earliest first: a later layer's key replaces the earlier one,
	but `tabs` and `panelSections` merge by name. frontend/src/pageFiles/views.js mergeViews does the same.
	"""
	merged = {}
	for layer in layers:
		named = {
			key: {**merged[key], **layer[key]}
			for key in NAMED_VIEWS_KEYS
			if isinstance(merged.get(key), dict) and isinstance(layer.get(key), dict)
		}
		merged = {**merged, **layer, **named}
	return merged


def read_views(path: str) -> dict:
	"""A views.json file, {} without one."""
	if not os.path.exists(path):
		return {}
	with open(path, encoding="utf-8") as file:  # nosemgrep: frappe-security-file-traversal
		return json.load(file)


def describe_commands(commands: dict[str, dict]) -> tuple[dict[str, str], int]:
	"""The commands as the context's `page` lists them, `{"<app>.<name>": "<args> <doc>"}`, at most MAX_COMMANDS; and the total."""
	described = {
		f"{app}.{name}": f"{command['args']} {command['doc']}".strip()
		for app, declared in commands.items()
		for name, command in declared.items()
	}
	return dict(list(described.items())[:MAX_COMMANDS]), len(described)


def read_declarations(path: str) -> dict[str, dict]:
	"""The commands a commands.js declares, {} without the file; kept until the file changes."""
	if not os.path.exists(path):
		return {}
	modified = os.path.getmtime(path)
	cached = _declarations.get(path)
	if cached and cached[0] == modified:
		return cached[1]
	with open(path, encoding="utf-8") as file:  # nosemgrep: frappe-security-file-traversal
		source = file.read()
	try:
		declared = run_checker({"mode": "commands", "source": source})
	except CheckerUnavailable:
		# check_script reports the checker itself
		return {}
	_declarations[path] = (modified, declared)
	return declared


def get_doctype_folder(doctype: str) -> str | None:
	"""The folder name of `doctype`'s page files, as `crm_lead`; None for a name that cannot be one."""
	folder = doctype.lower().replace(" ", "_")
	return folder if re.fullmatch(r"\w+", folder) else None


def get_path(app: str, *parts: str) -> str:
	return frappe.get_app_path(app, FOLDER, *parts)


def has_folder(app: str) -> bool:
	try:
		return os.path.isdir(get_path(app))
	except ImportError:
		# an app in apps.txt whose package this server cannot import has no folder to read
		return False
