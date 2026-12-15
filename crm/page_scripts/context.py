from difflib import get_close_matches

import frappe
from frappe import _
from frappe.model import no_value_fields
from frappe.utils import escape_html

from crm.api.generic_pages import (
	GENERIC_RECORD_PAGE_DOCTYPES,
	doctype_opens_in_crm,
	get_openable_doctypes,
)
from crm.page_scripts.apps import PageApps, describe_commands
from crm.page_scripts.fields import DocFields, ListFields
from crm.page_scripts.methods import get_api_script_names
from crm.page_scripts.names import SiteNames
from crm.page_scripts.rows import ScriptRows
from crm.page_scripts.rules import DIALOG_NOTE, VIEW_RULES
from crm.page_scripts.schema import PageSchema, load_schema

# "record", "list" and "body" may name an app's page that replaces the standard one
VIEWS_KEYS = ("record", "list", "body", "views", "default_view")
# the keys whose items a doctype's record.js adds, as its views.json lists them
APP_ITEM_KEYS = ("tabs", "panelSections")
DEFAULT_VIEWS = ["list", "group_by", "kanban"]
# the views whose scripts call the server, with page.call or a run path
CALLING_VIEWS = ("Form", "List")
MAX_SERVER_SCRIPTS = 50


def get_script_context(doctype: str, view: str) -> dict:
	"""The rules, what a page script can use on this doctype's page, and the scripts the page has."""
	schema = PageSchema(doctype, view)
	rows = ScriptRows(doctype, view)
	scripts = {"script": rows.site_script, "other_scripts": rows.get_other_scripts()}
	note = get_crm_doctype_note(doctype)
	if not schema.is_supported:
		return {**note, **unsupported_context(view), **scripts}
	pages = get_doctype_views(doctype)
	app_items = {key: pages.get(key, {}) for key in APP_ITEM_KEYS} if view == "Form" else {}
	writer = ContextWriter(schema, app_items)
	fields = {"doc": DocFields(writer.names).get()} if view == "Form" else {"row": ListFields(schema).get()}
	dialog = {"opensIn": DIALOG_NOTE} if view == "Form" and pages.get("record") == "dialog" else {}
	views = {"views": {key: pages[key] for key in VIEWS_KEYS if key in pages}}
	server = {"apiServerScripts": get_api_server_scripts()} if view in CALLING_VIEWS else {}
	return {
		**note,
		"rules": VIEW_RULES[view],
		**dialog,
		**views,
		**with_app_commands(writer.get(), view),
		**fields,
		**server,
		**scripts,
	}


def get_api_server_scripts() -> dict:
	"""{names, total?}: the first MAX_SERVER_SCRIPTS enabled API Server Script names; total when cut."""
	names = get_api_script_names()
	if len(names) <= MAX_SERVER_SCRIPTS:
		return {"names": names}
	return {"names": names[:MAX_SERVER_SCRIPTS], "total": len(names)}


def with_app_commands(described: dict, view: str) -> dict:
	"""`page` with the installed apps' commands that work on `view`, as `<app>.<name>`, and their total when cut."""
	if "page" not in described:
		return described
	commands, total = describe_commands(PageApps().get_commands(view))
	described = {**described, "page": {**described["page"], **commands}}
	return {**described, "commandsTotal": total} if total > len(commands) else described


def get_crm_doctype_note(doctype: str) -> dict:
	"""A note when CRM has its own page for the same name: an agent asked for Lead means CRM Lead."""
	crm_doctype = f"CRM {doctype}"
	if not doctype_opens_in_crm(crm_doctype):
		return {}
	note = f"This is the {doctype} page, not CRM's: CRM's {doctype} page is {crm_doctype}. Use {crm_doctype} unless the user named {doctype}."
	return {"doctypeNote": note}


def get_doctype_views(doctype: str) -> dict:
	"""`doctype`'s views.json, merged from the installed apps' layers (PageApps.get_views).

	A list page with no `views` offers list, group_by and kanban, and opens on list.
	"""
	return {"views": DEFAULT_VIEWS, "default_view": "list", **PageApps().get_views(doctype)}


def check_page_doctype(doctype: str, parent_doctype: str | None = None):
	"""Raise DoesNotExistError unless `doctype` has a record page in CRM; the error names the doctypes that do.

	With parent_doctype, `doctype` must instead be the child doctype of a table on that page doctype.
	"""
	if parent_doctype:
		check_page_doctype(parent_doctype)
		check_table_doctype(doctype, parent_doctype)
		return
	if doctype_opens_in_crm(doctype):
		return
	pages = [name for name in load_schema()["pageOf"] if name != "*"] + list(GENERIC_RECORD_PAGE_DOCTYPES)
	message = _("'{0}' has no record page in CRM.").format(escape_html(doctype))
	if close := get_close_matches(doctype, get_openable_doctypes(), n=3, cutoff=0.6):
		message += " " + _("Did you mean {0}?").format(", ".join(close))
	message += " " + _(
		"Record pages: {0}, and any other doctype that opens in CRM (not a child table or a single)."
	).format(", ".join(pages))
	frappe.throw(message, frappe.DoesNotExistError)


def check_table_doctype(doctype: str, parent_doctype: str):
	"""Raise DoesNotExistError unless a Table field of `parent_doctype` holds `doctype` rows."""
	tables = {
		field.options for field in frappe.get_meta(parent_doctype).get_table_fields(include_computed=True)
	}
	if doctype in tables:
		return
	message = _("'{0}' is not a table of {1}.").format(escape_html(doctype), escape_html(parent_doctype))
	if tables:
		message += " " + _("Its tables: {0}.").format(", ".join(sorted(tables)))
	frappe.throw(message, frappe.DoesNotExistError)


def unsupported_context(view: str) -> dict:
	note = f"{view} page scripts are not supported yet: check_script and save_script refuse them."
	return {"keys": {}, "properties": {}, "handlers": {}, "page": {}, "note": note}


class ContextWriter:
	"""The schema of one page, written compactly for an agent.

	app_items: the tabs and panel sections the doctype's record.js adds, by key, each {when},
	from its views.json; a script patches them as built-in ones.
	"""

	def __init__(self, schema: PageSchema, app_items: dict | None = None):
		self.schema = schema
		self.names = SiteNames(schema)
		self.app_items = app_items or {}

	@property
	def kinds(self) -> list[str]:
		return sorted({key["kind"] for key in self.schema.keys.values() if key.get("kind")})

	def get(self) -> dict:
		keys = {
			name: self.describe_key(name, key)
			for name, key in self.schema.keys.items()
			if key.get("appOnly") is not True
		}
		properties = {kind: group_by_text(self.describe_kind(kind)) for kind in self.kinds}
		if any("linkedList" in described for described in properties.values()):
			properties = {"linkedList": self.linked_list, **properties}
		described = {
			"keys": keys,
			"properties": properties,
			"handlers": {name: describe_handler(spec) for name, spec in self.schema.handlers.items()},
		}
		# a Kanban script has no function that gets page
		page = group_by_text(self.describe_page())
		return {**described, "page": page} if page else described

	def describe_key(self, name: str, key: dict) -> dict:
		on_page = key["pages"][self.schema.page]
		note = " ".join(text for text in (key.get("note"), on_page.get("note")) if text)
		if key["shape"] == "list":
			names = {"names": key["names"]} if key.get("names") else {}
			return {"shape": "list", **names, **({"note": note} if note else {})}
		if key["shape"] == "order":
			lists = [list_name for list_name, pages in key["lists"].items() if self.schema.page in pages]
			return {"lists": lists, "note": note}
		if key["shape"] == "value":
			takes = {"takes": on_page["patchable"], "action": self.create_action} if name == "create" else {}
			return {"type": describe_type(key), **takes, "note": note}
		if key["shape"] == "object":
			return {"kind": key["kind"], "note": note}
		if name == "fields":
			return {"kind": "field", "names": key["note"], "tables": self.get_tables()}
		return {**self.describe_items(name, key, on_page), **({"note": note} if note else {})}

	def describe_items(self, name: str, key: dict, on_page: dict) -> dict:
		builtin = self.names.get_builtin_names(name)
		when = on_page.get("builtinWhen") or {}
		if added := self.app_items.get(name):
			builtin = list(dict.fromkeys(builtin + list(added)))
			when = {**when, **{item: spec["when"] for item, spec in added.items() if spec.get("when")}}
		described = {"kind": key["kind"], "builtin": builtin}
		if labels := self.names.get_labels(name):
			described["labels"] = labels
		if when:
			described["when"] = when
		if builtin and on_page.get("patchable"):
			described["builtinTakes"] = on_page["patchable"]
		if name in ("header", "rowActions") and (actions := self.names.app_actions.get(name)):
			# a function or component says nothing more than the name: only a form or a path is described
			described["actions"] = {
				item: describe_action(action)
				for item, action in actions.items()
				if action.get("form") or is_path(action)
			}
			if not described["actions"]:
				del described["actions"]
		not_here = on_page.get("skipProperties") or []
		if not_here:
			described["notHere"] = not_here
		properties = self.schema.get_kind(key["kind"])["properties"]
		add_with = [
			names
			for names in self.schema.get_kind(key["kind"])["addsWith"]
			if not set(names) & set(not_here) and not any(properties[n].get("appOnly") is True for n in names)
		]
		described["addWith"] = " or ".join("+".join(names) for names in add_with)
		return described

	@property
	def create_action(self) -> dict:
		"""What New does on this list: CRM's list.js create, else Quick Entry then insert."""
		if action := self.names.app_actions.get("create"):
			return describe_action(action)
		return describe_action(
			{
				"form": {"doctype": self.schema.doctype, "layout": "Quick Entry"},
				"calls": "frappe.client.insert(doc)",
			}
		)

	def get_tables(self) -> dict[str, list[str]]:
		"""The columns of each child table a user edits on the page."""
		return {
			table: [
				df.fieldname for df in frappe.get_meta(child).fields if df.fieldtype not in no_value_fields
			]
			for table, child in self.names.page_tables.items()
		}

	@property
	def linked_list(self) -> str:
		return "{" + ", ".join(self.schema.json["linkedList"]) + "}"

	def describe_kind(self, kind: str) -> dict:
		"""The properties a site script may set: those only CRM's own files set are left out."""
		described = {}
		for name, spec in self.schema.get_kind(kind)["properties"].items():
			if spec.get("appOnly") is True:
				continue
			text = "linkedList" if name == "linkedList" else describe_type(spec)
			described[name] = f"{text}; {spec['note']}" if spec.get("note") else text
		return described

	def describe_page(self) -> dict:
		page = self.schema.page_spec
		signatures = page["signatures"]
		reads = {name: signatures.get(name, "read") for name in page["reads"]}
		return {**reads, **{name: signatures.get(name, "()") for name in page["commands"]}}


def is_path(action: dict) -> bool:
	return action.get("calls") not in (None, "a function", "a component")


def describe_action(action: dict) -> dict:
	"""A CRM action's form as one line (doctype · layout · existing), what it calls, and its dialogSize when set."""
	described = {"calls": action["calls"]} if action.get("calls") else {}
	if form := action.get("form"):
		existing = form.get("existing") or []
		parts = [form.get("doctype"), form.get("layout")]
		if existing:
			parts.append("existing: " + ", ".join(existing))
		described = {"form": " · ".join(str(part) for part in parts if part), **described}
	if size := action.get("dialogSize"):
		described["dialogSize"] = size
	return described


def group_by_text(described: dict) -> dict:
	"""Names that share a text, joined by commas, so each text appears once."""
	names_by_text = {}
	for name, text in described.items():
		names_by_text.setdefault(text, []).append(name)
	return {",".join(names): text for text, names in names_by_text.items()}


def describe_handler(spec: dict) -> str:
	text = f"({', '.join(spec['args'])})"
	return f"{text} {spec['note']}" if spec.get("note") else text


def describe_type(spec: dict) -> str:
	"""The types a site script may give; a type only CRM's own files give (appOnly) is left out."""
	types = spec["type"] if isinstance(spec["type"], list) else [spec["type"]]
	types = [t for t in types if t != spec.get("appOnly")]
	if spec.get("handler"):
		function = f"fn({', '.join(spec.get('args', ['page']))})"
		types = ["path" if t == "string" else function if t == "function" else t for t in types]
	elif spec.get("perRow"):
		types = [t for t in types if t != "function"] + [f"fn({', '.join(spec['args'])})"]
	elif spec.get("render"):
		types = ["fn(h, props)"]
	elif types == ["items"]:
		types = [f"{{name: {spec['kind']}}}"]
	elif spec.get("function") is False:
		types = [*types[:-1], f"{types[-1]} only"]
	return "|".join(types)
