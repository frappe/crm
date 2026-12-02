# Copyright (c) 2026, Smrikaam and contributors
# For license information, please see license.txt

import frappe


def execute():
	"""Add database indexes for Candidate Application list queries."""
	for col in ["email", "application_status", "submitted_on", "preferred_job_function"]:
		try:
			frappe.db.add_index("Candidate Application", [col])
		except Exception:
			pass

	frappe.db.commit()
