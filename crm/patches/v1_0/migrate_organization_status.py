import frappe


def execute():
	"""Ensure duplicate custom field is removed and existing organization records have status 'Active'."""
	# 1. Remove redundant custom field if present
	if frappe.db.exists("Custom Field", "CRM Organization-status"):
		frappe.delete_doc("Custom Field", "CRM Organization-status", ignore_permissions=True)
		frappe.clear_cache(doctype="CRM Organization")

	# 2. Backfill existing records with NULL or empty status to 'Active'
	frappe.db.sql("""
		UPDATE `tabCRM Organization`
		SET status = 'Active'
		WHERE status IS NULL OR status = ''
	""")
