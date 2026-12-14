import json

import frappe
from frappe import _
from frappe.custom.doctype.property_setter.property_setter import make_property_setter
from frappe.model import no_value_fields
from frappe.model.document import get_controller

LEAN_FIELD_KEYS = ("fieldname", "label", "fieldtype", "options")


def get_lean_fields(fields: list, keys: tuple = LEAN_FIELD_KEYS) -> list[dict]:
	"""The given keys of each field, once per fieldname."""
	rows = {}
	for field in fields:
		rows.setdefault(field.get("fieldname"), {key: field.get(key) for key in keys})
	return list(rows.values())


def get_meta_fields(doctype: str, allow_all_fieldtypes: bool = False) -> list:
	"""The DocFields of a doctype that hold a value, or every DocField with allow_all_fieldtypes."""
	not_allowed = [] if allow_all_fieldtypes else [*no_value_fields, "Read Only"]
	return [
		field
		for field in frappe.get_meta(doctype).fields
		if field.fieldtype not in not_allowed and field.fieldname
	]


def get_sort_fields(doctype: str) -> list[dict]:
	"""The fields a doctype's list can be sorted by."""
	fields = [
		{"label": _(field.label), "value": field.fieldname, "fieldname": field.fieldname}
		for field in frappe.get_meta(doctype).fields
		if field.fieldtype not in no_value_fields and field.label and field.fieldname and not field.is_virtual
	]
	for field in STANDARD_SORT_FIELDS:
		fields.append(
			{"label": _(field["label"]), "fieldname": field["fieldname"], "value": field["fieldname"]}
		)
	return fields


def get_filter_fields(doctype: str) -> list[dict]:
	"""The fields a doctype's list can be filtered by, each the meta's field dict plus is_tree."""
	controller = get_controller(doctype)
	restricted_fields = []
	if hasattr(controller, "get_non_filterable_fields"):
		restricted_fields = controller.get_non_filterable_fields()

	# Link fields to nested set doctypes can use the "descendants of" operators;
	# found the same way frappe's boot builds `nested_set_doctypes`
	tree_doctypes = set(frappe.get_all("DocField", {"fieldname": "lft"}, pluck="parent"))

	fields = []
	for field in get_standard_filter_fields(doctype) + frappe.get_meta(doctype).as_dict().get("fields", []):
		if (
			field.get("fieldname") in restricted_fields
			or field.get("fieldtype") not in FILTER_FIELDTYPES
			or field.get("is_virtual")
		):
			continue
		field["name"] = field.get("fieldname")
		field["label"] = _(field.get("label"))
		field["value"] = field.get("fieldname")
		field["is_tree"] = field.get("fieldtype") == "Link" and field.get("options") in tree_doctypes
		fields.append(field)
	return fields


def get_group_by_fields(doctype: str) -> list[dict]:
	"""The fields a doctype's list can be grouped by."""
	fields = [
		{"label": _(field.label), "fieldname": field.fieldname}
		for field in frappe.get_meta(doctype).fields
		if field.fieldtype in GROUP_BY_FIELDTYPES and field.label and field.fieldname and not field.is_virtual
	]
	for field in STANDARD_GROUP_BY_FIELDS:
		fields.append({"label": _(field["label"]), "fieldname": field["fieldname"]})
	return fields


def get_column_fields(doctype: str) -> list[dict]:
	"""The fields a doctype's list can show as columns."""
	fields = [
		{
			"label": _(field.label),
			"fieldtype": field.fieldtype,
			"fieldname": field.fieldname,
			"options": field.options,
		}
		for field in frappe.get_meta(doctype).fields
		if field.fieldtype not in no_value_fields and field.label and field.fieldname
	]
	for field in STANDARD_COLUMN_FIELDS:
		if field not in fields:
			fields.append({**field, "label": _(field["label"])})
	return fields


def get_quick_filters(doctype: str, cached: bool = True) -> list[dict]:
	"""The quick filters shown above a doctype's list, as the old crm.api.doc path returns them."""
	meta = frappe.get_meta(doctype, cached)
	fieldnames = get_quick_filter_fieldnames(doctype)
	if fieldnames is None:
		fields = [field for field in meta.fields if field.in_standard_filter]
	else:
		fields = [NAME_QUICK_FILTER if name == "name" else meta.get_field(name) for name in fieldnames]

	quick_filters = [get_quick_filter(field) for field in fields if field]
	if doctype == "CRM Lead":
		quick_filters = [f for f in quick_filters if f.get("fieldname") != "converted"]
	return quick_filters


def get_quick_filter(field):
	options = field.get("options")
	if field.get("fieldtype") == "Select" and options and isinstance(options, str):
		options = [{"label": option, "value": option} for option in options.split("\n")]
		if all(option.get("value") for option in options):
			options.insert(0, {"label": "", "value": ""})
	return {
		"label": _(field.get("label")),
		"fieldname": field.get("fieldname"),
		"fieldtype": field.get("fieldtype"),
		"options": options,
	}


def get_quick_filter_fieldnames(doctype: str) -> list[str] | None:
	"""The fieldnames saved in CRM Global Settings, or None when the doctype uses its standard filters."""
	settings = frappe.db.exists("CRM Global Settings", {"dt": doctype, "type": "Quick Filters"})
	if settings:
		return frappe.parse_json(frappe.db.get_value("CRM Global Settings", settings, "json")) or []


def save_quick_filters(doctype: str, fieldnames: list[str]):
	"""Store the quick filters in CRM Global Settings and mark them as the meta's standard filters."""
	meta = frappe.get_meta(doctype)
	for fieldname in fieldnames:
		if fieldname != "name" and not meta.get_field(fieldname):
			frappe.throw(_("{0} is not a field of {1}").format(fieldname, doctype))

	old_fieldnames = get_quick_filter_fieldnames(doctype)
	if old_fieldnames is None:
		old_fieldnames = [f.fieldname for f in meta.fields if f.in_standard_filter]

	save_quick_filter_fieldnames(doctype, fieldnames)
	for fieldname in old_fieldnames:
		if fieldname not in fieldnames:
			set_in_standard_filter(doctype, fieldname, 0)
	for fieldname in fieldnames:
		if fieldname not in old_fieldnames:
			set_in_standard_filter(doctype, fieldname, 1)
	frappe.clear_cache(doctype=doctype)


def save_quick_filter_fieldnames(doctype, fieldnames):
	if settings := frappe.db.exists("CRM Global Settings", {"dt": doctype, "type": "Quick Filters"}):
		frappe.db.set_value("CRM Global Settings", settings, "json", json.dumps(fieldnames))
		return
	frappe.get_doc(
		doctype="CRM Global Settings", dt=doctype, type="Quick Filters", json=json.dumps(fieldnames)
	).insert()


def set_in_standard_filter(doctype, fieldname, value):
	filters = {"doc_type": doctype, "field_name": fieldname, "property": "in_standard_filter"}
	if property_setter := frappe.db.exists("Property Setter", filters):
		frappe.db.set_value("Property Setter", property_setter, "value", value)
		return
	make_property_setter(
		doctype, fieldname, "in_standard_filter", value, "Check", validate_fields_for_doctype=False
	)


def get_standard_filter_fields(doctype):
	return [
		{"fieldname": "name", "fieldtype": "Link", "label": "Name", "options": doctype},
		{"fieldname": "owner", "fieldtype": "Link", "label": "Created By", "options": "User"},
		{"fieldname": "modified_by", "fieldtype": "Link", "label": "Last Updated By", "options": "User"},
		{"fieldname": "_user_tags", "fieldtype": "Data", "label": "Tags"},
		{"fieldname": "_liked_by", "fieldtype": "Data", "label": "Like"},
		{"fieldname": "_comments", "fieldtype": "Text", "label": "Comments"},
		{"fieldname": "_assign", "fieldtype": "Text", "label": "Assigned To"},
		{"fieldname": "creation", "fieldtype": "Datetime", "label": "Created On"},
		{"fieldname": "modified", "fieldtype": "Datetime", "label": "Last Updated On"},
	]


NAME_QUICK_FILTER = {"label": "Name", "fieldname": "name", "fieldtype": "Data"}
FILTER_FIELDTYPES = (
	"Check",
	"Data",
	"Float",
	"Int",
	"Currency",
	"Dynamic Link",
	"Link",
	"Long Text",
	"Select",
	"Small Text",
	"Text Editor",
	"Text",
	"Duration",
	"Rating",
	"Date",
	"Datetime",
)
GROUP_BY_FIELDTYPES = (
	"Check",
	"Data",
	"Float",
	"Int",
	"Currency",
	"Dynamic Link",
	"Link",
	"Select",
	"Duration",
	"Date",
	"Datetime",
)
STANDARD_SORT_FIELDS = (
	{"label": "Name", "fieldname": "name"},
	{"label": "Created On", "fieldname": "creation"},
	{"label": "Last Modified", "fieldname": "modified"},
	{"label": "Modified By", "fieldname": "modified_by"},
	{"label": "Owner", "fieldname": "owner"},
)
STANDARD_GROUP_BY_FIELDS = (
	*STANDARD_SORT_FIELDS,
	{"label": "Like", "fieldname": "_liked_by"},
	{"label": "Assigned To", "fieldname": "_assign"},
	{"label": "Comments", "fieldname": "_comments"},
	{"label": "Created On", "fieldname": "creation"},
	{"label": "Modified On", "fieldname": "modified"},
)
STANDARD_COLUMN_FIELDS = (
	{"label": "Name", "fieldtype": "Data", "fieldname": "name"},
	{"label": "Created On", "fieldtype": "Datetime", "fieldname": "creation"},
	{"label": "Last Modified", "fieldtype": "Datetime", "fieldname": "modified"},
	{"label": "Modified By", "fieldtype": "Link", "fieldname": "modified_by", "options": "User"},
	{"label": "Assigned To", "fieldtype": "Text", "fieldname": "_assign"},
	{"label": "Owner", "fieldtype": "Link", "fieldname": "owner", "options": "User"},
	{"label": "Like", "fieldname": "_liked_by", "fieldtype": "Data"},
)
