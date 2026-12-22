from typing import Literal

import frappe
from frappe import _
from frappe.utils import escape_html

from crm.fcrm.doctype.crm_fields_layout.side_panel import check_blocks
from crm.form_layout import fields as form_fields
from crm.form_layout import rename
from crm.form_layout.app_layout import check_part
from crm.form_layout.design import (
	AppLayoutStore,
	check_no_site_custom_fields,
	get_doctype_file,
	get_layout_store,
)
from crm.form_layout.mode import Mode, check_design, get_mode_refusal, get_served_mode
from crm.form_layout.parts import get_parts
from crm.form_layout.store import remove_field_from_layouts
from crm.page_scripts import context
from crm.page_scripts import save as script_save
from crm.page_scripts.check import ScriptCheck
from crm.page_scripts.rows import ScriptRows

Part = Literal["Details", "Side Panel", "Quick Entry", "Required Fields", "Grid Row", "Inbox Panel"]


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_form_layout(
	doctype: str,
	part: Part,
	default: bool = False,
	parent_doctype: str | None = None,
	mode: Mode = "Customize",
) -> dict:
	"""Return a doctype's layout of one part and the fields it can place.

	Returns doctype, part, is_submittable (the record, a row's parent record, can be submitted),
	is_default, can_change_fields (false on a core doctype such as User: only the layout saves), tabs ([{name, label}], none for
	Side Panel and Inbox Panel),
	sections ([{name, label, tab, collapsed, hidden, depends_on, columns: [{name, label, fields: [fieldname]}]}];
	hidden: never shown, depends_on: shown only while its condition holds, such as eval:doc.status == "Won";
	an Inbox Panel also lists its built-in blocks among them, in their places, as {name, label, block: true, hidden}
	with no columns: sla, contacts_section (CRM Deal) or person (CRM Lead), tasks and other_deals (CRM Deal);
	a block the layout does not place is in its default place, SLA and Contacts or Person on top, Tasks and
	Other deals at the bottom)
	and fields: every field but layout breaks, with fieldname, fieldtype, options, hidden,
	is_custom_field, can_delete and cannot_delete_reason (see delete_custom_field), allowed_fieldtypes
	(the types it can change to, its own first), label, reqd, read_only, default, description,
	depends_on, mandatory_depends_on, read_only_depends_on, and placeholder, fetch_from, fetch_if_empty,
	link_filters (JSON text, [[doctype, fieldname, operator, value]]), permlevel, ignore_user_permissions,
	ignore_versioning, in_import_template, translatable, ignore_xss_filter, button_color, in_list_view,
	in_standard_filter, in_global_search, allow_in_quick_entry, allow_on_submit, print_hide,
	print_hide_if_no_value, print_width, unique, set_only_once, no_copy, sort_options, precision,
	non_negative, length, hide_days, hide_seconds (min_value, max_value, make_attachment_public and
	mask too where Frappe has them).
	In Design mode: the layout the app ships (else the page's fallback) and the DocType's own fields (no
	site Custom Field or Property Setter), plus site_layout: true when this site keeps its own layout of
	the part, so its records do not show the app's. A custom doctype's layout is this site's in both modes.
	doctype: the DocType whose layout to return; for "Grid Row", the table's child DocType.
	part: "Details" (the record page's Details tab), "Side Panel", "Quick Entry", "Required Fields", "Grid Row"
		or "Inbox Panel" (the Inbox's details panel of a CRM Lead or CRM Deal; until saved, its Side Panel's
		field sections).
	default: whether to return the layout Reset puts back (the one CRM ships, else the page's fallback) instead of the saved one.
	parent_doctype: for "Grid Row", a DocType whose table uses doctype; its read permission is checked.
	mode: "Customize" (this site's layout and fields) or "Design" (the DocType's own, as its app ships them).
	"""
	frappe.has_permission(doctype, "read", parent_doctype=parent_doctype, throw=True)
	check_layout_doctype(doctype, part, parent_doctype)
	if mode == "Design":
		get_served_mode(doctype, mode)
	return get_layout_response(doctype, part, bool(default), parent_doctype, mode)


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_layout_parts(doctype: str, mode: Mode = "Customize") -> dict:
	"""Return the tables of a doctype whose rows have a layout to customize.

	Returns doctype, changed and tables ([{fieldname, label, doctype, placed_in, used_by, changed}]): each
	Table field, with its child doctype, the parts that place it ("Details", "Quick Entry") and the other
	DocTypes whose tables use the same child doctype, so share its "Grid Row" layout.
	changed: the doctype's own parts ("Details", "Side Panel", "Quick Entry", "Required Fields", and "Inbox Panel"
	on CRM Lead and CRM Deal) whose
	layout this site changed, so Reset puts back another one; a table's changed says the same of its
	"Grid Row" layout. In Design changed is always empty: the app's file is the layout.
	In Design also shipped: {part: app title or null} for the doctype's own parts, the app whose
	layouts.json ships each (such as "Frappe CRM"), and each table's shipped says the same of its "Grid Row".
	doctype: the DocType whose tables to return.
	mode: "Customize" (this site's fields and layouts) or "Design" (the DocType's own fields, the app's layouts).
	"""
	frappe.has_permission(doctype, "read", throw=True)
	context.check_page_doctype(doctype)
	if mode == "Design":
		get_served_mode(doctype, mode)
	return get_parts(doctype, mode)


@frappe.whitelist(methods=["POST"])
def save_form_layout(
	doctype: str,
	part: Part,
	sections: list[dict] | None = None,
	tabs: list[dict] | None = None,
	fields: dict[str, dict] | None = None,
	new_fields: list[dict] | None = None,
	parent_doctype: str | None = None,
	mode: Mode = "Customize",
) -> dict:
	"""Save a part's layout and field changes for every user.

	Returns the layout as get_form_layout does; in Design also written: the files the save wrote, from
	their app's repository, such as ["crm/fcrm/doctype/crm_deal/crm_deal.json",
	"crm/crm_pages/doctypes/crm_deal/layouts.json"] (none on a custom doctype). New fields are made first, as Custom Fields (on a custom
	doctype and in Design, as rows of the DocType); sections name them by their `key`. A core doctype takes no fields.
	doctype: the DocType whose layout to save; for "Grid Row", the table's child DocType.
	part: "Details", "Side Panel", "Quick Entry", "Required Fields", "Grid Row" or "Inbox Panel" (CRM Lead and
		CRM Deal only).
	sections: the part's sections, as get_form_layout returns them; leave out to keep the layout.
		Each section's tab names the tab it is on. An Inbox Panel's built-in blocks go in their order among
		them as {name, block: true, hidden} with no columns (label is ignored); a block left out keeps its
		place. Any other part, a name the doctype has no block of, or a block with columns is refused.
	tabs: the part's tabs in order, [{name, label}], as get_form_layout returns them; a tab with no
		sections is kept, and a renamed tab keeps its name. Leave out to keep the tabs it has.
	fields: field-wide changes by fieldname, such as {"status": {"reqd": 1, "label": "Stage"}}: any
		property get_form_layout returns, and fieldtype (one of the field's allowed_fieldtypes) and a
		custom field's options. A change to type, length, precision or unique is checked as Customize
		Form checks it and updates the table.
	new_fields: fields to make, each with key, label, fieldtype, options and any property.
	parent_doctype: for "Grid Row", a DocType whose table uses doctype.
	mode: "Customize" (saves for this site) or "Design" (developer mode on a standard doctype: the fields
		are the DocType's own rows and the layout is written into the app's layouts.json; a layout that
		places a site custom field is refused).
	"""
	check_can_save_layout()
	check_layout_doctype(doctype, part, parent_doctype)
	design = mode == "Design"
	store = get_layout_store(doctype, part, mode)
	if design:
		check_design(doctype)
	if isinstance(store, AppLayoutStore) and sections is not None:
		check_no_site_custom_fields(doctype, sections)
	if sections is not None:
		check_blocks(doctype, part, sections)
	if fields or new_fields:
		form_fields.check_can_change_fields(doctype)
	fieldnames = {
		field["key"]: form_fields.create_field(doctype, field, part, design) for field in new_fields or []
	}
	for fieldname, properties in (fields or {}).items():
		form_fields.set_properties(doctype, fieldname, properties, design)
	written = []
	if fields or new_fields:
		frappe.clear_cache(doctype=doctype)
		written.append(design and get_doctype_file(doctype))
	if sections is not None:
		for column in (column for section in sections for column in section.get("columns") or []):
			column["fields"] = [fieldnames.get(fieldname, fieldname) for fieldname in column["fields"]]
		written.append(store.save(sections, tabs))
	response = get_layout_response(doctype, part, parent_doctype=parent_doctype, mode=mode)
	if design:
		response["written"] = [path for path in written if path]
	return response


@frappe.whitelist(methods=["POST"])
def reset_form_layout(
	doctype: str, part: Part, parent_doctype: str | None = None, mode: Mode = "Customize"
) -> dict:
	"""Put back the layout CRM ships for a part, or else remove the saved one.

	Returns the layout as get_form_layout does. Without a shipped layout the page's fallback shows.
	Design mode has no reset on a standard doctype (the app's file is the layout); a custom doctype's
	layout is this site's, so it resets in both modes.
	doctype: the DocType whose layout to reset; for "Grid Row", the table's child DocType.
	part: "Details", "Side Panel", "Quick Entry", "Required Fields", "Grid Row" or "Inbox Panel" (CRM Lead and
		CRM Deal only).
	parent_doctype: for "Grid Row", a DocType whose table uses doctype.
	mode: "Customize" or "Design".
	"""
	check_can_save_layout()
	check_layout_doctype(doctype, part, parent_doctype)
	if mode == "Design":
		check_design(doctype)
	get_layout_store(doctype, part, mode).reset()
	return get_layout_response(doctype, part, parent_doctype=parent_doctype, mode=mode)


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_custom_field_usage(
	doctype: str, fieldname: str, parent_doctype: str | None = None, mode: Mode = "Customize"
) -> dict:
	"""Return whether a custom field can be deleted and how many records have a value.

	Returns {fieldname, label, can_delete, cannot_delete_reason, records_with_value}. cannot_delete_reason
	says why not ("Added by an app", "Only Administrator can delete it", ...) and is empty when it can go.
	records_with_value counts the records whose value is set (not 0 for a number or a check).
	doctype: the DocType the field is on, such as CRM Deal; for a table's row, the child DocType.
	fieldname: the field's name, such as custom_renewal_date.
	parent_doctype: for a table's row, a DocType whose table uses doctype.
	mode: "Customize" or "Design" (any field of the DocType's own can go).
	"""
	frappe.has_permission(doctype, "read", parent_doctype=parent_doctype, throw=True)
	context.check_page_doctype(doctype, parent_doctype)
	return form_fields.get_field_usage(doctype, fieldname, mode == "Design")


@frappe.whitelist(methods=["POST"])
def delete_custom_field(
	doctype: str, fieldname: str, parent_doctype: str | None = None, mode: Mode = "Customize"
) -> dict:
	"""Delete a custom field and take it off every CRM layout of its DocType.

	On a custom doctype any field can go: its DocField row is removed from the DocType.
	Returns {fieldname, deleted, layouts}: layouts are the CRM Fields Layout types it was on, such as
	["Data Fields", "Side Panel"]. As in Customize Form, the values stay in the database, hidden.
	A field an app added cannot be deleted, nor one Administrator made, by another user
	(see get_custom_field_usage).
	doctype: the DocType the field is on, such as CRM Deal; for a table's row, the child DocType.
	fieldname: the custom field's name, such as custom_renewal_date.
	parent_doctype: for a table's row, a DocType whose table uses doctype.
	mode: "Customize" or "Design" (developer mode on a standard doctype: deletes the DocType's own field
		from the app's code).
	"""
	if mode == "Design":
		check_design(doctype)
	form_fields.check_can_change_fields(doctype)
	context.check_page_doctype(doctype, parent_doctype)
	form_fields.delete_custom_field(doctype, fieldname, mode == "Design")
	return {"fieldname": fieldname, "deleted": True, "layouts": remove_field_from_layouts(doctype, fieldname)}


@frappe.whitelist(methods=["POST"])
def rename_field(doctype: str, fieldname: str, new_fieldname: str, parent_doctype: str | None = None) -> dict:
	"""Rename a DocType's own field in Design mode, values and CRM layouts with it.

	Returns {fieldname, new_fieldname, layouts, written}: layouts are the parts whose layout placed it, now
	renamed in this site's rows and the app's layouts.json; written the app files written, from their app's
	repository (none on a custom doctype). Values move to the new column as a patch's rename_field
	moves them; the old column stays. Code, reports and scripts that name the old fieldname break.
	Design mode only: developer mode on a standard doctype (it changes the app's code), any custom doctype.
	A name another field or column has is refused.
	doctype: the DocType the field is on, such as CRM Deal; for a table's row, the child DocType.
	fieldname: the field's current name, such as next_step.
	new_fieldname: the name to give it, such as follow_up.
	parent_doctype: for a table's row, a DocType whose table uses doctype.
	"""
	check_design(doctype)
	context.check_page_doctype(doctype, parent_doctype)
	return {
		"fieldname": fieldname,
		"new_fieldname": new_fieldname,
		**rename.rename_field(doctype, fieldname, new_fieldname),
	}


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_script_context(doctype: str, view: Literal["Form", "List", "Kanban", "Cards"] = "Form") -> dict:
	"""Return the rules for a page script and what it can use on a doctype's page.

	Returns {rules, views, keys, properties, handlers, page, doc or row, apiServerScripts, script, other_scripts}.
	views is the doctype's views.json: views, the list page's view types, default_view, the one it
	opens on until the user sets their own default, and record: "dialog" when a record opens in a
	dialog. doc (Form) is the doctype's fields as name:type, grouped by the tab or side panel that
	shows them; row (List, Kanban, Cards) is the fields a row loads, those a script adds to fetch,
	and options: each Select field's values, the keys a column's badge, icon or tooltip map takes.
	script is the site's script {name, script}, the row that wins on the page, or null; other_scripts are the others, with a summary.
	Kanban and Cards have no page: no card function gets one.
	apiServerScripts (Form, List) is {names, total?}: the enabled API Server Scripts page.call and run
	may name, sorted, at most 50; total is the count when the list is cut.
	doctype: the doctype whose page the script is for, such as CRM Deal.
	view: Form (the record page), List (the list page), Kanban (the kanban board's cards) or Cards
		(the Cards view's cards: CRM's own cards.js, which save_script does not take).
	"""
	frappe.only_for("System Manager")
	context.check_page_doctype(doctype)
	return context.get_script_context(doctype, view)


@frappe.whitelist(methods=["GET", "POST"])
@frappe.read_only()
def check_script(
	doctype: str,
	view: Literal["Form", "List", "Kanban", "Cards"],
	script: str,
	name: str | None = None,
	new_name: str | None = None,
) -> dict:
	"""Return the problems of a page script and a one-line summary of what it does.

	Returns {problems, summary}: each problem is {level, path, code, message, known?, line?}.
	A read: POST is allowed because a script is too long for a query string.
	doctype: the doctype whose page the script is for.
	view: Form (the record page), List (the list page), Kanban (the kanban board's cards) or Cards
		(a cards.js).
	script: the script's source, a module with one `export default { ... }`.
	name: the script row the draft changes, as save_script takes it; none for a new script.
	new_name: the name the draft saves under; an error when blank or another script has it.
	"""
	frappe.only_for("System Manager")
	context.check_page_doctype(doctype)
	check = ScriptCheck(doctype, view, script).run()
	name_problem = script_save.get_name_problem(name, new_name)
	problems = [*check.problems, name_problem] if name_problem else check.problems
	return {"problems": problems, "summary": check.summary}


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_scripts(
	doctype: str, view: Literal["Form", "List", "Kanban"] = "Form", with_script: bool = False
) -> list[dict]:
	"""Return a page's scripts, the one that wins first.

	Returns [{name, enabled, priority, format, is_standard, summary, script?}]: every CRM Form Script
	row of the doctype and view, on or off. The page runs CRM's own file first, then the rows from the
	last of this list to the first, so where two set the same thing the higher row wins. format is
	"page" (export default { ... }) or "old" (a class or setupForm script, not checked).
	doctype: the doctype whose page the scripts are for, such as CRM Deal.
	view: Form (the record page), List (the list page) or Kanban (the kanban board's cards).
	with_script: also return each row's source as script.
	"""
	frappe.only_for("System Manager")
	context.check_page_doctype(doctype)
	return ScriptRows(doctype, view).get_listed_rows(with_script)


@frappe.whitelist(methods=["POST"])
def save_script(
	doctype: str,
	view: Literal["Form", "List", "Kanban"],
	script: str | None = None,
	name: str | None = None,
	new_name: str | None = None,
	enabled: bool | None = None,
) -> dict:
	"""Check a page script and save it, by default as the site's script for the page.

	Returns {saved, name, summary, problems}: with an error-level problem nothing is saved,
	saved is false and name is null. Without name or new_name it writes the site's script, enabled.
	A changed script is checked, except an old-format row's that stays old-format.
	CRM's standard rows only take enabled.
	doctype: the doctype whose page the script is for.
	view: Form (the record page), List (the list page) or Kanban (the kanban board's cards).
	script: the script's source, a module with one `export default { ... }`; leave out to keep a
		named row's source.
	name: the row to change, from get_scripts.
	new_name: a new row's name, or the name to rename the row called name to.
	enabled: whether the page runs the script; a named row keeps its state when left out.
	"""
	frappe.only_for("System Manager")
	context.check_page_doctype(doctype)
	return script_save.save_script(doctype, view, script, name, new_name, enabled)


@frappe.whitelist(methods=["POST"])
def delete_script(name: str) -> dict:
	"""Delete one of a page's scripts.

	Returns {name, deleted}. CRM's standard rows cannot be deleted, only switched off.
	name: the script's name, from get_scripts.
	"""
	frappe.only_for("System Manager")
	doc = frappe.get_doc("CRM Form Script", name)
	if doc.is_standard:
		frappe.throw(_("'{0}' comes with CRM: switch it off instead.").format(escape_html(name)))
	doc.delete()
	return {"name": name, "deleted": True}


def check_layout_doctype(doctype: str, part: str, parent_doctype: str | None):
	"""A "Grid Row" part names the page doctype whose table holds `doctype`; no other part does. Only a
	lead and a deal have an "Inbox Panel"."""
	if (part == "Grid Row") != bool(parent_doctype):
		frappe.throw(_('Give parent_doctype for a "Grid Row" part, and only for it.'), frappe.ValidationError)
	check_part(doctype, part)
	context.check_page_doctype(doctype, parent_doctype)


def check_can_save_layout():
	if not frappe.has_permission("CRM Fields Layout", "write"):
		frappe.throw(_("Not permitted to modify fields layout"), frappe.PermissionError)


def get_layout_response(
	doctype: str,
	part: str,
	default: bool = False,
	parent_doctype: str | None = None,
	mode: str = "Customize",
) -> dict:
	store = get_layout_store(doctype, part, mode)
	design = mode == "Design"
	response = {
		"doctype": doctype,
		"part": part,
		# a table's row is submitted with its record
		"is_submittable": bool(frappe.get_meta(parent_doctype or doctype).is_submittable),
		**store.get_layout(default=default),
		"can_change_fields": (
			not get_mode_refusal(doctype, mode) if design else form_fields.can_change_fields(doctype)
		),
		"fields": form_fields.get_fields(doctype, design),
	}
	if design:
		response["site_layout"] = isinstance(store, AppLayoutStore) and store.has_site_layout
	return response
