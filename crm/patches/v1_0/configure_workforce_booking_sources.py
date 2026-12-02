# Copyright (c) 2026, Smrikaam and contributors
# For license information, please see license.txt

import frappe


def execute():
	"""
	Configure Smrikaam Workforce and Smrikaam Workforce Careers website sources
	without deleting existing records or creating duplicate sources.
	"""
	# 1. Ensure Smrikaam Workforce source is active
	if frappe.db.exists("Website Booking Source", "src_smrikaam_workforce"):
		frappe.db.set_value(
			"Website Booking Source",
			"src_smrikaam_workforce",
			{
				"source_name": "Smrikaam Workforce",
				"connection_status": "Connected",
				"is_active": 1,
			},
			update_modified=False,
		)

	# 2. Rename existing Talento Partner Portal source to Smrikaam Workforce Careers if present
	careers_target = None
	if frappe.db.exists("Website Booking Source", "src_talento_partner_portal_7def62"):
		careers_target = "src_talento_partner_portal_7def62"
	elif frappe.db.exists("Website Booking Source", "src_smrikaam_workforce_careers"):
		careers_target = "src_smrikaam_workforce_careers"

	if careers_target:
		frappe.db.set_value(
			"Website Booking Source",
			careers_target,
			{
				"source_name": "Smrikaam Workforce Careers",
				"description": "Smrikaam Workforce Careers – Candidate Resume Applications",
				"connection_status": "Connected",
				"is_active": 1,
			},
			update_modified=False,
		)
	else:
		doc = frappe.new_doc("Website Booking Source")
		doc.source_id = "src_smrikaam_workforce_careers"
		doc.source_name = "Smrikaam Workforce Careers"
		doc.domain = "careers.smrikaamworkforce.com"
		doc.website_type = "Other"
		doc.description = "Smrikaam Workforce Careers – Candidate Resume Applications"
		doc.connection_status = "Connected"
		doc.is_active = 1
		doc.generate_credentials()
		doc.insert(ignore_permissions=True)

	frappe.db.commit()
