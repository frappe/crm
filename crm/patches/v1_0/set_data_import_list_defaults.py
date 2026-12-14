import json

import frappe

from crm.fcrm.doctype.crm_view_settings.site_defaults import (
	LAST_MODIFIED,
	SITE_DEFAULT_COLUMNS,
	column,
	get_site_default_view,
)

DOCTYPE = "Data Import"
# what the site-default row held before the list moved to the generic page
OLD_COLUMNS = [
	column("name", "ID", "Data"),
	column("status", "Status", "Select"),
	column("reference_doctype", "Document Type", "Link"),
	column("import_type", "Import Type", "Select"),
	column("import_file", "Import File", "Attach"),
	LAST_MODIFIED,
]


def execute():
	"""Data Import's new default columns, on a site whose admin left the old ones."""
	name = get_site_default_view(DOCTYPE)
	if not name:
		return
	doc = frappe.get_doc("CRM View Settings", name)
	if json.loads(doc.columns or "[]") != OLD_COLUMNS:
		return
	columns = SITE_DEFAULT_COLUMNS[DOCTYPE]
	doc.columns = json.dumps(columns)
	doc.rows = json.dumps(list(dict.fromkeys(["name", *(c["key"] for c in columns)])))
	doc.save(ignore_permissions=True)
