import json

import frappe
from frappe import _
from frappe.model import default_fields, optional_fields


def column(key, label, type, **extra):
	return {"label": label, "type": type, "key": key, **extra}


ASSIGNED_TO = column("_assign", "Assigned To", "Text")
LAST_MODIFIED = column("modified", "Last Modified", "Datetime")

# Used only to seed: after that the site-default rows hold the columns, and an admin may change them.
# No widths: a column shares the list's width until a user sets one.
SITE_DEFAULT_COLUMNS = {
	"CRM Lead": [
		column("lead_name", "Full Name", "Data"),
		column("organization", "Organization", "Link", options="CRM Organization"),
		column("status", "Status", "Link", options="CRM Lead Status"),
		column("email", "Email", "Data"),
		column("mobile_no", "Mobile No.", "Data"),
		ASSIGNED_TO,
		LAST_MODIFIED,
	],
	"CRM Deal": [
		column("organization", "Organization", "Link", options="CRM Organization"),
		column("annual_revenue", "Annual Revenue", "Currency", align="right"),
		column("status", "Status", "Link", options="CRM Deal Status"),
		column("email", "Email", "Data"),
		column("mobile_no", "Mobile No.", "Data"),
		ASSIGNED_TO,
		LAST_MODIFIED,
	],
	"CRM Task": [
		column("title", "Title", "Data"),
		column("status", "Status", "Select"),
		column("priority", "Priority", "Select"),
		column("due_date", "Due Date", "Date"),
		column("assigned_to", "Assigned To", "Link"),
		LAST_MODIFIED,
	],
	"CRM Call Log": [
		column("caller", "Caller", "Link", options="User"),
		column("receiver", "Receiver", "Link", options="User"),
		column("type", "Type", "Select"),
		column("status", "Status", "Select"),
		column("duration", "Duration", "Duration"),
		column("creation", "Created On", "Datetime"),
	],
	"FCRM Note": [
		column("title", "Title", "Data"),
		column("content", "Content", "Text Editor"),
		column("reference_docname", "Reference", "Dynamic Link"),
		column("owner", "Created By", "Link"),
		LAST_MODIFIED,
	],
	"CRM Organization": [
		column("organization_name", "Organization", "Data"),
		column("website", "Website", "Data"),
		column("industry", "Industry", "Link", options="CRM Industry"),
		column("annual_revenue", "Annual Revenue", "Currency"),
		LAST_MODIFIED,
	],
	"Contact": [
		column("full_name", "Name", "Data"),
		column("email_id", "Email", "Data"),
		column("mobile_no", "Phone", "Data"),
		column("company_name", "Organization", "Data"),
		LAST_MODIFIED,
	],
	# the file name is the row's title (data_import/list.js); the ID stays under Columns
	"Data Import": [
		column("import_file", "File", "Attach"),
		column("reference_doctype", "Records", "Link", options="DocType"),
		column("status", "Status", "Select"),
		column("import_type", "Type", "Select"),
		column("owner", "Created By", "Link", options="User"),
		LAST_MODIFIED,
	],
	"Email Template": [
		column("name", "Name", "Data"),
		column("subject", "Subject", "Data"),
		column("enabled", "Enabled", "Check"),
		column("reference_doctype", "Doctype", "Link"),
		LAST_MODIFIED,
	],
}


def create_site_default_views():
	"""One site-default list row per doctype in SITE_DEFAULT_COLUMNS; a doctype that has one keeps it."""
	for doctype, columns in SITE_DEFAULT_COLUMNS.items():
		if has_site_default_view(doctype):
			continue
		frappe.get_doc(
			{
				"doctype": "CRM View Settings",
				"label": "List",
				"type": "list",
				"dt": doctype,
				"is_standard": 1,
				"columns": json.dumps(columns),
				"rows": json.dumps(list(dict.fromkeys(["name", *(c["key"] for c in columns)]))),
			}
		).insert(ignore_permissions=True)


def has_site_default_view(doctype):
	return bool(get_site_default_view(doctype))


def get_site_default_view(doctype, view_type="list"):
	filters = {"dt": doctype, "type": view_type, "is_standard": 1, "user": ["is", "not set"]}
	views = frappe.get_all(
		"CRM View Settings", filters=filters, order_by="creation asc", limit=1, pluck="name"
	)
	return views[0] if views else None


# what a site default keeps of a column: which field, its label and width, and how it draws
SITE_DEFAULT_COLUMN_KEYS = ("key", "label", "type", "options", "width")


def save_site_default_columns(doctype, view_type, columns):
	"""Set the columns, their order and widths of a view type's site-default row; create it if missing."""
	columns = [get_site_default_column(doctype, column) for column in columns]
	rows = list(dict.fromkeys(["name", *(column["key"] for column in columns)]))
	name = get_site_default_view(doctype, view_type)
	doc = frappe.get_doc("CRM View Settings", name) if name else new_site_default_view(doctype, view_type)
	doc.columns = json.dumps(columns)
	doc.rows = json.dumps(rows)
	doc.save(ignore_permissions=True)
	return doc


def new_site_default_view(doctype, view_type):
	label = "Group By" if view_type == "group_by" else "List"
	return frappe.get_doc(
		{"doctype": "CRM View Settings", "label": label, "type": view_type, "dt": doctype, "is_standard": 1}
	)


def get_site_default_column(doctype, column):
	"""The column's stored keys; its key must name a field of `doctype`, and each value is text."""
	key = column.get("key")
	if not isinstance(key, str) or not is_column_field(doctype, key):
		frappe.throw(_("{0} is not a field of {1}").format(key, doctype))
	for name in SITE_DEFAULT_COLUMN_KEYS:
		if column.get(name) is not None and not isinstance(column[name], str):
			frappe.throw(_("The column {0} has a {1} that is not text").format(key, name))
	return {name: column[name] for name in SITE_DEFAULT_COLUMN_KEYS if column.get(name)}


def is_column_field(doctype, key):
	return key in default_fields or key in optional_fields or frappe.get_meta(doctype).has_field(key)
