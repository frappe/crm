"""A site's own layouts: CRM Fields Layout rows, one per doctype and part. The one place that reads them.

A part with no row draws the layout its app ships (app_layout.py), else the caller's fallback.
"""

import json

import frappe

from crm.form_layout.app_layout import STORED_TYPES, get_app_layout

# each CRM Fields Layout type, and the part it keeps
PARTS = {stored: part for part, stored in STORED_TYPES.items()}


def get_layout(doctype: str, part: str) -> list | None:
	"""A part's layout: the site's row, else the app file's, else None. An empty row counts as none."""
	return get_site_layout(doctype, part) or get_app_layout(doctype, part)


def get_site_layout(doctype: str, part: str) -> list | None:
	"""The site's own layout of a part, None without a row or with an empty one."""
	layouts = frappe.get_all(
		"CRM Fields Layout", filters={"dt": doctype, "type": STORED_TYPES[part]}, pluck="layout", limit=1
	)
	return json.loads(layouts[0]) if layouts and layouts[0] else None


def get_site_layouts(doctype: str | None = None) -> list[tuple[str, str, list]]:
	"""Every site row, or a doctype's, as (doctype, part, layout); rows with no layout are left out."""
	filters = {"dt": doctype} if doctype else {}
	rows = frappe.get_all("CRM Fields Layout", filters=filters, fields=["dt", "type", "layout"])
	return [(row.dt, PARTS[row.type], json.loads(row.layout)) for row in rows if row.layout]


def set_site_layout(doctype: str, part: str, layout: list, ignore_permissions: bool = False):
	"""Keep a part's layout for this site. One equal to the app file's is not kept: the file draws."""
	if layout == get_app_layout(doctype, part):
		delete_site_layout(doctype, part, ignore_permissions)
		return
	filters = {"dt": doctype, "type": STORED_TYPES[part]}
	if name := frappe.db.exists("CRM Fields Layout", filters):
		doc = frappe.get_doc("CRM Fields Layout", name)
	else:
		doc = frappe.new_doc("CRM Fields Layout")
		doc.update(filters)
	doc.layout = json.dumps(layout)
	doc.save(ignore_permissions=ignore_permissions)


def delete_site_layout(doctype: str, part: str, ignore_permissions: bool = False):
	"""Drop the site's row of a part, so the app file draws."""
	if name := frappe.db.exists("CRM Fields Layout", {"dt": doctype, "type": STORED_TYPES[part]}):
		frappe.delete_doc("CRM Fields Layout", name, ignore_permissions=ignore_permissions)


def delete_shipped_site_layouts():
	"""Drop the site's rows of every part an app file ships, so the files draw (FCRM Settings restore defaults)."""
	for doctype, part, _layout in get_site_layouts():
		if get_app_layout(doctype, part) is not None:
			delete_site_layout(doctype, part, ignore_permissions=True)
