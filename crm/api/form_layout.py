from typing import Literal

import frappe
from frappe import _

from crm.form_layout import fields as form_fields
from crm.form_layout.store import FormLayoutStore

Part = Literal["Details", "Side Panel"]


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_form_layout(doctype: str, part: Part, default: bool = False) -> dict:
	"""Return a doctype's Details or Side Panel layout and the fields it can place.

	Returns doctype, part, is_default, can_change_fields, tabs ([{name, label}], Details only),
	sections ([{name, label, tab, collapsed, columns: [{name, label, fields: [fieldname]}]}])
	and fields: every field but layout breaks, with fieldname, fieldtype, options, hidden,
	is_custom_field, label, reqd, read_only, default, description, depends_on,
	mandatory_depends_on and read_only_depends_on.
	doctype: the DocType whose layout to return.
	part: "Details" (the record page's Details tab) or "Side Panel".
	default: whether to return the part's default layout instead of the saved one.
	"""
	frappe.has_permission(doctype, "read", throw=True)
	return get_layout_response(doctype, part, bool(default))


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
	doctype: the DocType whose layout to save.
	part: "Details" or "Side Panel".
	sections: the part's sections, as get_form_layout returns them; leave out to keep the layout.
	tabs: the Details tabs, [{name, label}], as get_form_layout returns them.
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
	"""Remove a part's saved layout, so the default one shows.

	Returns the default layout as get_form_layout does.
	doctype: the DocType whose layout to reset.
	part: "Details" or "Side Panel".
	"""
	check_can_save_layout()
	FormLayoutStore(doctype, part).reset()
	return get_layout_response(doctype, part)


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_link_targets(query: str = "", limit: int = 50) -> dict:
	"""Return the record types a new Link field can point to, CRM's own first.

	Returns targets ([{name, label, is_crm}], label without a "CRM " start) and has_more.
	query: text the DocType name contains.
	limit: the most targets to return, 200 at most.
	"""
	form_fields.check_can_change_fields()
	return form_fields.get_link_targets(query, min(int(limit), 200))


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
