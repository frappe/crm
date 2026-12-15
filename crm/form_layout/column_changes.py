"""Field changes that can alter a table's column (type, length, precision, unique, options), checked
the way Customize Form checks them."""

import frappe
from frappe import _
from frappe.core.doctype.doctype.doctype import validate_fields_for_doctype
from frappe.custom.doctype.customize_form.customize_form import ALLOWED_FIELDTYPE_CHANGE
from frappe.utils import cstr

COLUMN_PROPERTIES = ("fieldtype", "length", "precision", "unique", "options")


def get_allowed_fieldtypes(field, types: tuple) -> list[str]:
	"""The types `field` can change to, its own first: Customize Form's groups, kept to `types`.

	A Data field becomes a Select only when it is a custom field with no options (such as Email):
	Customize Form does not set a standard field's options, and Email is no choice.
	"""
	allowed = {
		fieldtype
		for group in ALLOWED_FIELDTYPE_CHANGE
		if field.fieldtype in group
		for fieldtype in group
		if fieldtype in types
	}
	allowed.discard(field.fieldtype)
	if field.fieldtype == "Data" and (field.options or not field.get("is_custom_field")):
		allowed.discard("Select")
	return [field.fieldtype, *sorted(allowed)]


def check_column_changes(doctype: str, field, properties: dict, keys=COLUMN_PROPERTIES) -> bool:
	"""Throw unless Customize Form would take the `keys` in `properties` for `field`; return whether
	the table needs updating (frappe.db.updatedb)."""
	form = frappe.new_doc("Customize Form")
	form.doc_type = doctype
	form.flags.update_db = False
	changed = frappe._dict({**field.as_dict(), **properties})
	meta = frappe.get_meta(doctype)
	for key in keys:
		if key not in properties or cstr(properties[key]) == cstr(field.get(key)):
			continue
		if not form.allow_property_change(key, [field], changed, meta):
			frappe.throw(_("Cannot change {0} of {1}").format(key, field.label or field.fieldname))
	return bool(form.flags.update_db)


def apply_column_changes(doctype: str):
	"""After a standard field's Property Setters: check the doctype's fields and update its table."""
	frappe.clear_cache(doctype=doctype)
	validate_fields_for_doctype(doctype)
	frappe.db.updatedb(doctype)
