import json

import frappe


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
		column("from", "From (number)", "Data"),
		column("to", "To (number)", "Data"),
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
	"Data Import": [
		column("name", "ID", "Data"),
		column("status", "Status", "Select"),
		column("reference_doctype", "Document Type", "Link"),
		column("import_type", "Import Type", "Select"),
		column("import_file", "Import File", "Attach"),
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
	filters = {"dt": doctype, "type": "list", "is_standard": 1, "user": ["is", "not set"]}
	return bool(frappe.get_all("CRM View Settings", filters=filters, limit=1))
