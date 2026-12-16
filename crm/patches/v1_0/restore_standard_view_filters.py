import json

import frappe

# Leads and Deals moved to the generic list on this day; it saved their standard views with no filters
MOVED_ON = "2026-12-08"


def execute():
	"""Give back the filters a Lead or Deal standard view lost to the generic list's saves."""
	views = frappe.get_all(
		"CRM View Settings",
		filters={"is_standard": 1, "dt": ["in", ["CRM Lead", "CRM Deal"]]},
		fields=["name", "filters"],
	)
	for view in views:
		if has_filters(view.filters):
			continue
		filters = get_lost_filters(view.name)
		if filters:
			frappe.db.set_value("CRM View Settings", view.name, "filters", filters, update_modified=False)


def get_lost_filters(view_name: str) -> str | None:
	"""The filters the first save on or after MOVED_ON cleared, if one did."""
	versions = frappe.get_all(
		"Version",
		filters={"ref_doctype": "CRM View Settings", "docname": view_name, "creation": [">=", MOVED_ON]},
		fields=["data"],
		order_by="creation asc",
	)
	for version in versions:
		changed = frappe.parse_json(version.data or "{}").get("changed") or []
		for fieldname, old, new in changed:
			if fieldname == "filters" and has_filters(old) and not has_filters(new):
				return old
	return None


def has_filters(value) -> bool:
	try:
		return bool(json.loads(value or "{}"))
	except (TypeError, ValueError):
		return False
