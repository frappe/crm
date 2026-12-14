from typing import Literal

import frappe
from frappe import _

from crm.form_layout import fields as form_fields
from crm.form_layout.parts import get_tables
from crm.form_layout.store import FormLayoutStore

Part = Literal["Details", "Side Panel", "Quick Entry", "Required Fields", "Grid Row"]


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_form_layout(
	doctype: str, part: Part, default: bool = False, parent_doctype: str | None = None
) -> dict:
	"""Return a doctype's layout of one part and the fields it can place.

	Returns doctype, part, is_default, can_change_fields, tabs ([{name, label}], none for Side Panel),
	sections ([{name, label, tab, collapsed, hidden, depends_on, columns: [{name, label, fields: [fieldname]}]}];
	hidden: never shown, depends_on: shown only while its condition holds, such as eval:doc.status == "Won")
	and fields: every field but layout breaks, with fieldname, fieldtype, options, hidden,
	is_custom_field, label, reqd, read_only, default, description, depends_on,
	mandatory_depends_on and read_only_depends_on.
	doctype: the DocType whose layout to return; for "Grid Row", the table's child DocType.
	part: "Details" (the record page's Details tab), "Side Panel", "Quick Entry", "Required Fields" or "Grid Row".
	default: whether to return the layout Reset puts back (the one CRM ships, else the page's fallback) instead of the saved one.
	parent_doctype: for "Grid Row", a DocType whose table uses doctype; its read permission is checked.
	"""
	frappe.has_permission(doctype, "read", parent_doctype=parent_doctype, throw=True)
	return get_layout_response(doctype, part, bool(default))


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_layout_parts(doctype: str) -> dict:
	"""Return the tables of a doctype whose rows have a layout to customize.

	Returns doctype and tables ([{fieldname, label, doctype, placed_in, used_by}]): each Table field, with
	its child doctype, the parts that place it ("Details", "Quick Entry") and the other DocTypes whose
	tables use the same child doctype, so share its "Grid Row" layout.
	doctype: the DocType whose tables to return.
	"""
	frappe.has_permission(doctype, "read", throw=True)
	return {"doctype": doctype, "tables": get_tables(doctype)}


@frappe.whitelist(methods=["POST"])
def save_form_layout(
	doctype: str,
	part: Part,
	sections: list[dict] | None = None,
	tabs: list[dict] | None = None,
	fields: dict[str, dict] | None = None,
	new_fields: list[dict] | None = None,
) -> dict:
	"""Save a part's layout and field changes for every user.

	Returns the layout as get_form_layout does. New fields are made first as Custom Fields; sections name them by their `key`.
	doctype: the DocType whose layout to save; for "Grid Row", the table's child DocType.
	part: "Details", "Side Panel", "Quick Entry", "Required Fields" or "Grid Row".
	sections: the part's sections, as get_form_layout returns them; leave out to keep the layout.
	tabs: the part's tabs, [{name, label}], as get_form_layout returns them.
	fields: field-wide changes by fieldname, such as {"status": {"reqd": 1, "label": "Stage"}}.
	new_fields: fields to make, each with key, label, fieldtype, options and any property.
	"""
	check_can_save_layout()
	if fields or new_fields:
		form_fields.check_can_change_fields()
	fieldnames = {field["key"]: form_fields.create_field(doctype, field) for field in new_fields or []}
	for fieldname, properties in (fields or {}).items():
		form_fields.set_properties(doctype, fieldname, properties)
	if fields or new_fields:
		frappe.clear_cache(doctype=doctype)
	if sections is not None:
		for column in (column for section in sections for column in section["columns"]):
			column["fields"] = [fieldnames.get(fieldname, fieldname) for fieldname in column["fields"]]
		FormLayoutStore(doctype, part).save(sections, tabs)
	return get_layout_response(doctype, part)


@frappe.whitelist(methods=["POST"])
def reset_form_layout(doctype: str, part: Part) -> dict:
	"""Put back the layout CRM ships for a part, or else remove the saved one.

	Returns the layout as get_form_layout does. Without a shipped layout the page's fallback shows.
	doctype: the DocType whose layout to reset; for "Grid Row", the table's child DocType.
	part: "Details", "Side Panel", "Quick Entry", "Required Fields" or "Grid Row".
	"""
	check_can_save_layout()
	FormLayoutStore(doctype, part).reset()
	return get_layout_response(doctype, part)


def check_can_save_layout():
	if not frappe.has_permission("CRM Fields Layout", "write"):
		frappe.throw(_("Not permitted to modify fields layout"), frappe.PermissionError)


def get_layout_response(doctype: str, part: str, default: bool = False) -> dict:
	return {
		"doctype": doctype,
		"part": part,
		**FormLayoutStore(doctype, part).get_layout(default=default),
		"can_change_fields": form_fields.can_change_fields(),
		"fields": form_fields.get_fields(doctype),
	}
