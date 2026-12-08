import json

import frappe
from frappe import _
from frappe.model import no_value_fields, table_fields

# too tall or too wide for a side panel row
NOT_IN_SIDE_PANEL = (
	*table_fields,
	*no_value_fields,
	"Small Text",
	"Text",
	"Long Text",
	"Text Editor",
	"HTML Editor",
	"Markdown Editor",
	"Code",
	"JSON",
	"Attach Image",
)


def get_default_side_panel(doctype: str) -> list[dict]:
	"""Side Panel sections for a doctype with no Side Panel layout: the fields of its first section that has any.

	Leaves out hidden fields, the title and image fields, tables and long text.
	"""
	meta = frappe.get_meta(doctype)
	fieldnames = []
	for field in meta.fields:
		if field.fieldtype in ("Section Break", "Tab Break") and fieldnames:
			break
		if field.hidden or field.fieldtype in NOT_IN_SIDE_PANEL:
			continue
		if field.fieldname not in (meta.title_field, meta.image_field):
			fieldnames.append(field.fieldname)
	if not fieldnames:
		return []
	return [
		{
			"label": _("Details"),
			"name": "details_section",
			"opened": True,
			"columns": [{"name": "details_column", "fields": fieldnames}],
		}
	]


def get_side_panel_layout(doctype: str) -> list[dict]:
	"""The doctype's saved Side Panel sections, or get_default_side_panel's when none are saved.

	An empty saved layout falls back too, as in get_fields_layout: the layout editor starts from
	the default sections. Fallback sections carry `is_default`, so the generic desktop record page
	hides them until a layout is saved; built-in pages and the phone page still show them.
	"""
	layouts = frappe.get_list(
		"CRM Fields Layout", filters={"dt": doctype, "type": "Side Panel"}, pluck="layout", limit=1
	)
	layout = json.loads(layouts[0]) if layouts and layouts[0] else None
	if layout:
		return layout
	return [{**section, "is_default": True} for section in get_default_side_panel(doctype)]
