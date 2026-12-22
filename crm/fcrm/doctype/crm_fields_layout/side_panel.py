import frappe
from frappe import _
from frappe.model import no_value_fields, table_fields

from crm.form_layout.site_layout import get_layout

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
	"""The doctype's Side Panel sections (the site's, else its app's), or get_default_side_panel's.

	An empty saved layout falls back too, as in get_fields_layout: the layout editor starts from
	the default sections. Fallback sections carry `is_default`, so the generic desktop record page
	hides them until a layout is saved; built-in pages and the phone page still show them.
	"""
	if layout := get_layout(doctype, "Side Panel"):
		return layout
	return [{**section, "is_default": True} for section in get_default_side_panel(doctype)]


def get_inbox_panel_layout(doctype: str) -> list[dict]:
	"""A lead's or a deal's Inbox Panel sections (the site's, else its app's), else get_inbox_panel_fallback's."""
	return get_layout(doctype, "Inbox Panel") or get_inbox_panel_fallback(doctype)


def get_inbox_panel_fallback(doctype: str) -> list[dict]:
	"""The field sections of the doctype's Side Panel, which the Inbox Panel shows until it has its own.

	The Inbox draws its other sections itself, so a section with no columns (such as Contacts) is left out.
	"""
	return [
		{key: value for key, value in section.items() if key != "is_default"}
		for section in get_side_panel_layout(doctype)
		if "columns" in section
	]


# the Inbox Panel's built-in blocks, by doctype: where each goes while its layout does not place it
TOP_BLOCKS = {"CRM Lead": ["sla", "person"], "CRM Deal": ["sla", "contacts_section"]}
BOTTOM_BLOCKS = {"CRM Lead": ["tasks"], "CRM Deal": ["tasks", "other_deals"]}


def get_block_names(doctype: str) -> list[str]:
	"""The built-in blocks of a lead's or a deal's Inbox Panel, in their default order."""
	return TOP_BLOCKS.get(doctype, []) + BOTTOM_BLOCKS.get(doctype, [])


def with_blocks(doctype: str, layout: list[dict]) -> list[dict]:
	"""An Inbox Panel layout's field sections with every built-in block among them, as `to_block` gives it.

	A stored block (an entry with no columns, such as `{"name": "tasks"}`) keeps its place; a block the
	layout does not place goes to its default place: SLA and Contacts or Person on top, Tasks and
	Other deals at the bottom. An entry with no columns that is not one of the doctype's blocks is left out.
	"""
	names = get_block_names(doctype)
	placed = [entry for entry in layout if "columns" in entry or entry.get("name") in names]
	stored = {entry["name"] for entry in placed if "columns" not in entry}
	top = [{"name": name} for name in TOP_BLOCKS[doctype] if name not in stored]
	bottom = [{"name": name} for name in BOTTOM_BLOCKS[doctype] if name not in stored]
	return [entry if "columns" in entry else to_block(entry) for entry in top + placed + bottom]


def to_block(entry: dict) -> dict:
	return {
		"name": entry["name"],
		"label": get_block_labels()[entry["name"]],
		"block": True,
		"hidden": bool(entry.get("hidden")),
	}


def from_block(block: dict) -> dict:
	"""A block as the Inbox Panel row keeps it: its name, and hidden when hidden."""
	return {"name": block["name"], "hidden": True} if block.get("hidden") else {"name": block["name"]}


def check_blocks(doctype: str, part: str, sections: list[dict]):
	"""Refuse a block outside the Inbox Panel, one the doctype does not have, one with columns, one given
	twice, or an Inbox Panel field section named as a block."""
	blocks = [section for section in sections if section.get("block")]
	if blocks and part != "Inbox Panel":
		frappe.throw(
			_("Only the Inbox Panel has built-in blocks, not the {0}.").format(part), frappe.ValidationError
		)
	names = get_block_names(doctype)
	for section in sections:
		if part == "Inbox Panel" and not section.get("block") and section.get("name") in names:
			frappe.throw(
				_("{0} is the name of a built-in block; give the section another name.").format(
					section["name"]
				),
				frappe.ValidationError,
			)
	for block in blocks:
		if block.get("name") not in names:
			frappe.throw(
				_("{0} is not a built-in block of the {1} Inbox Panel; use one of {2}.").format(
					block.get("name"), doctype, ", ".join(names)
				),
				frappe.ValidationError,
			)
		if block.get("columns"):
			frappe.throw(_("The {0} block has no columns.").format(block["name"]), frappe.ValidationError)
	given = [block["name"] for block in blocks]
	if len(set(given)) != len(given):
		frappe.throw(_("A built-in block is given twice."), frappe.ValidationError)


def get_block_labels() -> dict[str, str]:
	return {
		"sla": _("SLA"),
		"contacts_section": _("Contacts"),
		"person": _("Person"),
		"tasks": _("Tasks"),
		"other_deals": _("Other deals"),
	}
