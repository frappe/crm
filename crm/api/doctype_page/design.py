"""What Design mode adds to the DocType page: desk-only settings and the DocType's own row lists."""

import frappe
from frappe import _

# Customize Form's doctype properties that change only desk; Design shows them under "On desk only".
DESK_ONLY_KEYS = (
	"default_view",
	"force_re_route_to_default_view",
	"is_calendar_and_gantt",
	"show_preview_popup",
	"hide_toolbar",
	"grid_page_length",
	"rows_threshold_for_grid_search",
	"allow_bulk_edit",
)
# the DocType's row lists Design edits (Connections, Buttons on a record, Status colors), and their columns
LISTS = {
	"links": ("link_doctype", "link_fieldname", "group", "hidden"),
	"actions": ("label", "action_type", "action", "group", "hidden"),
	"states": ("title", "color"),
}
# columns of a Connections row that point into a child table; kept as they were
KEPT_LINK_KEYS = ("parent_doctype", "is_child_table", "table_fieldname")


def get_lists(doc) -> dict[str, list[dict]]:
	"""The DocType's own rows of each list; rows Customize Form added on this site (custom) are left out."""
	return {
		key: [{column: row.get(column) for column in columns} for row in doc.get(key) if not row.custom]
		for key, columns in LISTS.items()
	}


def set_lists(doc, lists: dict[str, list[dict]]):
	"""Replace the DocType's own rows of each list given; this site's custom rows stay after them."""
	if unknown := sorted(set(lists) - set(LISTS)):
		frappe.throw(_("{0} is not a DocType list").format(", ".join(unknown)), frappe.ValidationError)
	for key, rows in lists.items():
		own = {get_row_key(key, row): row for row in doc.get(key) if not row.custom}
		custom = [row for row in doc.get(key) if row.custom]
		doc.set(key, [])
		for row in rows:
			kept = own.get(get_row_key(key, row))
			values = {column: row.get(column) for column in LISTS[key]}
			if key == "links" and kept:
				values.update({column: kept.get(column) for column in KEPT_LINK_KEYS})
			doc.append(key, values)
		for row in custom:
			doc.append(key, row.as_dict())


def get_row_key(key: str, row) -> tuple:
	return tuple(row.get(column) for column in LISTS[key][:2])


def count_site_custom_fields(doctype: str) -> int:
	return frappe.db.count("Custom Field", {"dt": doctype})
