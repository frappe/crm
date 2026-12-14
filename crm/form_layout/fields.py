"""A doctype's fields as the Customize dialog edits them: field-wide properties and new Custom Fields."""

import frappe
from frappe import _
from frappe.custom.doctype.customize_form.customize_form import docfield_properties
from frappe.custom.doctype.property_setter.property_setter import make_property_setter

# what the dialog changes on a field; type, fetch and permissions stay on the DocType page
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
)
LAYOUT_BREAKS = ("Section Break", "Column Break", "Tab Break")


def get_fields(doctype: str) -> list[dict]:
	"""Every field a layout can place, with the properties the dialog shows."""
	fields = []
	for field in frappe.get_meta(doctype).fields:
		if field.fieldtype in LAYOUT_BREAKS:
			continue
		fields.append(
			{
				"fieldname": field.fieldname,
				"fieldtype": field.fieldtype,
				"options": field.options or "",
				"hidden": field.hidden,
				"is_custom_field": bool(field.get("is_custom_field")),
				**{
					key: field.get(key) or ("" if docfield_properties[key] != "Check" else 0)
					for key in PROPERTIES
				},
			}
		)
	return fields


def can_change_fields() -> bool:
	"""Field-wide changes are Customize Form's: they need the rights to make Custom Fields and Property Setters."""
	return all(frappe.has_permission(doctype, "create") for doctype in ("Custom Field", "Property Setter"))


def check_can_change_fields():
	if not can_change_fields():
		frappe.throw(_("Not permitted to change fields"), frappe.PermissionError)


def create_field(doctype: str, field: dict) -> str:
	"""Make a Custom Field from a new field's `label`, `fieldtype`, `options` and properties; return its fieldname."""
	if field.get("fieldtype") not in NEW_FIELD_TYPES:
		frappe.throw(_("A new field cannot be of type {0}").format(field.get("fieldtype")))
	doc = frappe.get_doc(
		{
			"doctype": "Custom Field",
			"dt": doctype,
			"fieldtype": field["fieldtype"],
			"options": field.get("options") or "",
			"insert_after": "append",
			**{key: field[key] for key in PROPERTIES if key in field},
		}
	)
	doc.insert()
	return doc.fieldname


def set_properties(doctype: str, fieldname: str, properties: dict):
	"""Set field-wide properties: on the Custom Field itself, else through Property Setters."""
	unknown = set(properties) - set(PROPERTIES)
	if unknown:
		frappe.throw(_("Cannot change {0} here").format(", ".join(sorted(unknown))))
	field = frappe.get_meta(doctype).get_field(fieldname)
	if not field or field.fieldtype in LAYOUT_BREAKS:
		frappe.throw(_("{0} has no field {1}").format(doctype, fieldname))
	if field.get("is_custom_field"):
		custom_field = frappe.get_doc("Custom Field", {"dt": doctype, "fieldname": fieldname})
		custom_field.update(properties)
		custom_field.save()
		return
	for key, value in properties.items():
		set_property(doctype, fieldname, key, value)


def set_property(doctype: str, fieldname: str, key: str, value):
	filters = {"doc_type": doctype, "field_name": fieldname, "property": key}
	if name := frappe.db.exists("Property Setter", filters):
		frappe.db.set_value("Property Setter", name, "value", value)
		return
	make_property_setter(doctype, fieldname, key, value, docfield_properties[key], is_system_generated=False)


def get_link_targets(query: str, limit: int) -> dict:
	"""Record types a Link field can point to, CRM's own first; `label` drops a "CRM " start."""
	crm_modules = frappe.get_module_list("crm")
	filters = {"istable": 0, "issingle": 0, "name": ["like", f"%{query}%"]}
	crm = get_doctypes({**filters, "module": ["in", crm_modules]}, limit)
	others = (
		get_doctypes({**filters, "module": ["not in", crm_modules]}, limit - len(crm))
		if len(crm) <= limit
		else []
	)
	targets = [{"name": name, "label": crm_label(name), "is_crm": True} for name in crm]
	targets += [{"name": name, "label": name, "is_crm": False} for name in others]
	return {"targets": targets[:limit], "has_more": len(targets) > limit}


def get_doctypes(filters: dict, limit: int) -> list[str]:
	"""Up to `limit` + 1 DocType names, so the caller knows when there are more."""
	if limit < 0:
		return []
	return frappe.get_list("DocType", filters=filters, pluck="name", order_by="name asc", limit=limit + 1)


def crm_label(name: str) -> str:
	for start in ("CRM ", "FCRM "):
		if name.startswith(start):
			return name[len(start) :]
	return name
