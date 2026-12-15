"""A doctype's fields as the Customize dialog edits them: field-wide properties and new Custom Fields."""

import frappe
from frappe import _
from frappe.custom.doctype.customize_form.customize_form import docfield_properties
from frappe.custom.doctype.property_setter.property_setter import make_property_setter
from frappe.model import core_doctypes_list

from crm.form_layout import doctype_fields
from crm.form_layout.column_changes import (
	COLUMN_PROPERTIES,
	apply_column_changes,
	check_column_changes,
	get_allowed_fieldtypes,
)

# what the dialog changes on a field
PROPERTIES = (
	"label",
	"reqd",
	"read_only",
	"default",
	"description",
	"depends_on",
	"mandatory_depends_on",
	"read_only_depends_on",
)
# the panel's "More" group; a property this Frappe does not have (min_value, max_value, mask and
# make_attachment_public came after version 16) is left out
MORE_PROPERTIES = tuple(
	key
	for key in (
		"placeholder",
		"fetch_from",
		"fetch_if_empty",
		"link_filters",
		"permlevel",
		"ignore_user_permissions",
		"ignore_versioning",
		"in_import_template",
		"translatable",
		"ignore_xss_filter",
		"mask",
		"button_color",
		"in_list_view",
		"in_standard_filter",
		"in_global_search",
		"allow_in_quick_entry",
		"allow_on_submit",
		"print_hide",
		"print_hide_if_no_value",
		"print_width",
		"unique",
		"set_only_once",
		"no_copy",
		"sort_options",
		"precision",
		"non_negative",
		"min_value",
		"max_value",
		"length",
		"hide_days",
		"hide_seconds",
		"make_attachment_public",
	)
	if key in docfield_properties
)
# what a change can set: the properties, and an existing field's type and options
CHANGEABLE = (*PROPERTIES, *MORE_PROPERTIES, "fieldtype", "options")
NEW_FIELD_TYPES = (
	"Data",
	"Select",
	"Link",
	"Date",
	"Datetime",
	"Check",
	"Currency",
	"Int",
	"Float",
	"Text",
	"Phone",
	"Small Text",
	"Long Text",
	"Text Editor",
	"Percent",
	"Rating",
	"Duration",
	"Time",
	"Color",
	"Autocomplete",
	"Attach",
	"Attach Image",
	"Code",
	"JSON",
	"HTML Editor",
	"Markdown Editor",
	"Password",
	"Geolocation",
	"Icon",
	"Table",
	"Table MultiSelect",
	"Dynamic Link",
	"Image",
	"HTML",
	"Read Only",
	"Heading",
	"Button",
	"Attachment Gallery",
	"Signature",
	"Barcode",
)
TABLE_TYPES = ("Table", "Table MultiSelect")
# the types Frappe refuses with no options
NEEDS_OPTIONS = ("Link", *TABLE_TYPES, "Dynamic Link")
# Frappe's check_unique_and_text and check_precision
UNIQUE_TYPES = ("Data", "Link", "Read Only", "Int")
PRECISIONS = ("", "1", "2", "3", "4", "5", "6")
LAYOUT_BREAKS = ("Section Break", "Column Break", "Tab Break")
# types whose empty value is 0, not null
NUMBER_TYPES = ("Check", "Int", "Float", "Currency", "Percent", "Rating", "Duration")


def get_fields(doctype: str, design: bool = False) -> list[dict]:
	"""Every field a layout can place, with the properties the dialog shows.

	With `design`, the DocType's own fields as its definition holds them: no Custom Field, no Property Setter.
	"""
	fields = []
	standing, can_delete = get_standing(doctype, design), can_delete_fields(doctype)
	for field in get_docfields(doctype, design):
		if field.fieldtype in LAYOUT_BREAKS:
			continue
		reason = get_delete_block(field, standing, can_delete)
		fields.append(
			{
				"fieldname": field.fieldname,
				"fieldtype": field.fieldtype,
				"options": field.options or "",
				"hidden": field.hidden,
				"is_custom_field": bool(field.get("is_custom_field")),
				"can_delete": not reason,
				"cannot_delete_reason": reason,
				"allowed_fieldtypes": get_fieldtypes(field, design),
				**{key: field.get(key) or get_empty_value(key) for key in (*PROPERTIES, *MORE_PROPERTIES)},
			}
		)
	return fields


def get_fieldtypes(field, design: bool = False) -> list[str]:
	"""The types `field` can change to, its own first: Customize Form's safe changes, or in Design every
	type a new field can have (the DocType's save, and the database, refuse a change that cannot be made)."""
	if not design:
		return get_allowed_fieldtypes(field, NEW_FIELD_TYPES)
	return [field.fieldtype, *sorted(set(NEW_FIELD_TYPES) - {field.fieldtype})]


def get_docfields(doctype: str, design: bool = False) -> list:
	return frappe.get_doc("DocType", doctype).fields if design else frappe.get_meta(doctype).fields


def get_standing(doctype: str, design: bool) -> str:
	"""In Design every field is the DocType's own row, as on a custom doctype."""
	return "custom" if design else get_doctype_standing(doctype)


def get_empty_value(key: str) -> int | str:
	# a check and a permission level are 0 when not set; other properties are blank
	return 0 if docfield_properties[key] == "Check" or key == "permlevel" else ""


def get_doctype_standing(doctype: str) -> str:
	""" "core" for the doctypes Customize Form refuses, "custom" for one made on a site, else "standard"."""
	if doctype in core_doctypes_list:
		return "core"
	return "custom" if frappe.get_meta(doctype).custom else "standard"


def can_change_fields(doctype: str | None = None) -> bool:
	"""Field-wide changes need the rights to make Custom Fields and Property Setters, and no core doctype."""
	if doctype in core_doctypes_list:
		return False
	return all(frappe.has_permission(doctype, "create") for doctype in ("Custom Field", "Property Setter"))


def check_can_change_fields(doctype: str | None = None):
	"""Throw unless the user can change `doctype`'s fields: a core doctype's are Frappe's own."""
	if doctype in core_doctypes_list:
		frappe.throw(_("Core DocTypes cannot be customized."), frappe.PermissionError)
	if not can_change_fields():
		frappe.throw(_("Not permitted to change fields"), frappe.PermissionError)


def can_delete_fields(doctype: str | None = None) -> bool:
	return can_change_fields(doctype) and bool(frappe.has_permission("Custom Field", "delete"))


def get_delete_block(field, standing: str, can_delete: bool) -> str:
	"""Why the dialog cannot delete `field` (a DocField of the meta), or "" when it can, as Frappe rules it.

	Any field of a custom doctype can go: it is a DocField row the site made.
	"""
	if standing == "core":
		return _("Core DocTypes cannot be customized.")
	if field.get("is_custom_field"):
		if field.get("is_system_generated"):
			return _("Added by an app")
		if field.get("owner") == "Administrator" and frappe.session.user != "Administrator":
			return _("Only Administrator can delete it")
	elif standing != "custom":
		return _("Only a custom field can be deleted")
	if not can_delete:
		return _("Only a System Manager can delete fields")
	return ""


def get_field_usage(doctype: str, fieldname: str, design: bool = False) -> dict:
	"""Whether a field can be deleted here, and how many records have a value in it."""
	field = get_layout_field(doctype, fieldname, design)
	reason = get_delete_block(field, get_standing(doctype, design), can_delete_fields(doctype))
	return {
		"fieldname": fieldname,
		"label": field.label or fieldname,
		"can_delete": not reason,
		"cannot_delete_reason": reason,
		"records_with_value": count_values(doctype, field),
	}


def count_values(doctype: str, field) -> int:
	if field.get("is_virtual") or not frappe.db.has_column(doctype, field.fieldname):
		return 0
	is_set = ("!=", 0) if field.fieldtype in NUMBER_TYPES else ("is", "set")
	return frappe.db.count(doctype, {field.fieldname: is_set})


def delete_custom_field(doctype: str, fieldname: str, design: bool = False):
	"""Delete a custom field as Customize Form does, or a DocType's own field (custom doctype, Design):
	its column and values stay in the database."""
	check_can_change_fields(doctype)
	field = get_layout_field(doctype, fieldname, design)
	if reason := get_delete_block(field, get_standing(doctype, design), can_delete_fields(doctype)):
		frappe.throw(reason, frappe.PermissionError)
	if not field.get("is_custom_field"):
		doctype_fields.delete_field(doctype, fieldname)
		return
	frappe.delete_doc(
		"Custom Field", frappe.db.get_value("Custom Field", {"dt": doctype, "fieldname": fieldname})
	)


def get_layout_field(doctype: str, fieldname: str, design: bool = False):
	"""The field from the meta, or in Design the DocType's own row (a site custom field is not one)."""
	field = next((each for each in get_docfields(doctype, design) if each.fieldname == fieldname), None)
	if not field or field.fieldtype in LAYOUT_BREAKS:
		frappe.throw(_("{0} has no field {1}").format(doctype, fieldname), frappe.DoesNotExistError)
	return field


def create_field(doctype: str, field: dict, part: str = "Details", design: bool = False) -> str:
	"""Make a field from a new field's `label`, `fieldtype`, `options` and properties; return its fieldname.

	A Custom Field, or in Design and on a custom doctype a row of the DocType itself.
	"""
	check_can_change_fields(doctype)
	check_new_field(doctype, field, part)
	values = {
		"fieldtype": field["fieldtype"],
		"options": field.get("options") or "",
		**get_custom_field_values(
			{key: field[key] for key in (*PROPERTIES, *MORE_PROPERTIES) if key in field}
		),
	}
	if design or frappe.get_meta(doctype).custom:
		return doctype_fields.add_field(doctype, values)
	doc = frappe.get_doc({"doctype": "Custom Field", "dt": doctype, "insert_after": "append", **values})
	doc.insert()
	return doc.fieldname


def check_new_field(doctype: str, field: dict, part: str):
	"""Refuse a new field Frappe would refuse, or would quietly change, with a message that names it."""
	fieldtype = field.get("fieldtype")
	label = field.get("label") or fieldtype
	if fieldtype not in NEW_FIELD_TYPES:
		frappe.throw(_("A new field cannot be of type {0}").format(fieldtype))
	if fieldtype in TABLE_TYPES and frappe.get_meta(doctype).istable:
		frappe.throw(_("A table's row cannot hold a table: {0}").format(label))
	if fieldtype == "Attachment Gallery" and part == "Quick Entry":
		frappe.throw(_("Quick entry cannot hold an attachment gallery: {0}").format(label))
	if fieldtype in NEEDS_OPTIONS and not field.get("options"):
		frappe.throw(get_missing_options_message(fieldtype, label))
	check_column_values(fieldtype, field, label)


def get_missing_options_message(fieldtype: str, label: str) -> str:
	if fieldtype == "Link":
		return _("Choose what {0} links to").format(label)
	if fieldtype == "Dynamic Link":
		return _("Choose the field {0} takes its record type from").format(label)
	return _("Choose the table whose rows {0} holds").format(label)


def check_column_values(fieldtype: str, properties: dict, label: str):
	"""Unique and precision only as Frappe takes them: its own message would not name the field."""
	if properties.get("unique") and fieldtype not in UNIQUE_TYPES:
		frappe.throw(_("{0} cannot be unique: only Data, Link, Read Only and Int fields can").format(label))
	if str(properties.get("precision") or "") not in PRECISIONS:
		frappe.throw(_("Precision of {0} must be between 1 and 6").format(label))


def set_properties(doctype: str, fieldname: str, properties: dict, design: bool = False):
	"""Set field-wide properties: on the Custom Field or the DocField (custom doctype, Design), else through
	Property Setters.

	A change that alters the column (type, length, precision, unique) is checked as Customize Form
	checks it, and the table is updated as it updates it.
	"""
	check_can_change_fields(doctype)
	unknown = set(properties) - set(CHANGEABLE)
	if unknown:
		frappe.throw(_("Cannot change {0} here").format(", ".join(sorted(unknown))))
	field = get_layout_field(doctype, fieldname, design)
	if properties.get("fieldtype") not in (None, *get_fieldtypes(field, design)):
		frappe.throw(_("{0} cannot become a {1} field").format(field.label, properties["fieldtype"]))
	check_column_values(
		properties.get("fieldtype") or field.fieldtype, get_changed(field, properties), field.label
	)
	is_custom_field = field.get("is_custom_field")
	if is_custom_field or design or frappe.get_meta(doctype).custom:
		# the field's options are its own; the Custom Field's or DocType's save updates the table, and in
		# Design the DocType's save takes any type
		skipped = ("options", "fieldtype") if design else ("options",)
		check_column_changes(doctype, field, properties, [k for k in COLUMN_PROPERTIES if k not in skipped])
		if is_custom_field:
			custom_field = frappe.get_doc("Custom Field", {"dt": doctype, "fieldname": fieldname})
			custom_field.update(get_custom_field_values(properties))
			custom_field.save()
		else:
			doctype_fields.set_field_properties(doctype, fieldname, get_custom_field_values(properties))
		rebuild_search_if_changed(doctype, field, properties)
		return
	alters_column = check_column_changes(doctype, field, properties)
	for key, value in properties.items():
		set_property(doctype, fieldname, key, value)
	if alters_column:
		apply_column_changes(doctype)
	rebuild_search_if_changed(doctype, field, properties)


def get_changed(field, properties: dict) -> dict:
	"""Unique and precision as set, so a change that keeps an old value Frappe took is not refused."""
	return {
		key: properties[key]
		for key in ("unique", "precision")
		if key in properties and str(properties[key] or "") != str(field.get(key) or "")
	}


def rebuild_search_if_changed(doctype: str, field, properties: dict):
	"""As Customize Form does: a field in or out of global search re-indexes the doctype's records."""
	if "in_global_search" not in properties:
		return
	if bool(int(properties["in_global_search"] or 0)) == bool(field.in_global_search):
		return
	frappe.enqueue(
		"frappe.utils.global_search.rebuild_for_doctype", doctype=doctype, enqueue_after_commit=True
	)


def get_custom_field_values(properties: dict) -> dict:
	"""A blank JSON property (link_filters) as no value: MariaDB checks a JSON column and refuses ""."""
	return {
		key: None if docfield_properties.get(key) == "JSON" and not value else value
		for key, value in properties.items()
	}


def set_property(doctype: str, fieldname: str, key: str, value):
	filters = {"doc_type": doctype, "field_name": fieldname, "property": key}
	if name := frappe.db.exists("Property Setter", filters):
		frappe.db.set_value("Property Setter", name, "value", value)
		return
	make_property_setter(doctype, fieldname, key, value, docfield_properties[key], is_system_generated=False)


def get_link_targets(query: str, limit: int) -> dict:
	"""Record types a Link field can point to, CRM's own first; `label` drops a "CRM " start."""
	return get_targets({"istable": 0, "issingle": 0, "name": ["like", f"%{query}%"]}, limit)


def get_child_tables(query: str, limit: int, has_link_field: bool = False) -> dict:
	"""Child tables a Table field can hold, as get_link_targets lists them; `has_link_field` keeps
	the ones a Table MultiSelect can hold."""
	filters = [["DocType", "istable", "=", 1], ["DocType", "name", "like", f"%{query}%"]]
	if has_link_field:
		filters.append(["DocField", "fieldtype", "=", "Link"])
	return get_targets(filters, limit)


def get_targets(filters: dict | list, limit: int) -> dict:
	crm_modules = frappe.get_module_list("crm")
	crm = get_doctypes(with_filter(filters, "module", ["in", crm_modules]), limit)
	others = (
		get_doctypes(with_filter(filters, "module", ["not in", crm_modules]), limit - len(crm))
		if len(crm) <= limit
		else []
	)
	targets = [{"name": name, "label": crm_label(name), "is_crm": True} for name in crm]
	targets += [{"name": name, "label": name, "is_crm": False} for name in others]
	return {"targets": targets[:limit], "has_more": len(targets) > limit}


def with_filter(filters: dict | list, key: str, condition: list) -> dict | list:
	if isinstance(filters, dict):
		return {**filters, key: condition}
	return [*filters, ["DocType", key, *condition]]


def get_doctypes(filters: dict | list, limit: int) -> list[str]:
	"""Up to `limit` + 1 DocType names, so the caller knows when there are more."""
	if limit < 0:
		return []
	return frappe.get_list(
		"DocType", filters=filters, pluck="name", order_by="name asc", limit=limit + 1, distinct=True
	)


def crm_label(name: str) -> str:
	for start in ("CRM ", "FCRM "):
		if name.startswith(start):
			return name[len(start) :]
	return name
