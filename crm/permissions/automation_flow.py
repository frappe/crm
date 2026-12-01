# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe import _


def validate_run_as(doc, method=None):
	"""Automation User lets a flow act as any user, so only System Managers may save one."""
	if doc.run_as == "Automation User" and "System Manager" not in frappe.get_roles():
		frappe.throw(
			_("Only a System Manager can save an automation that runs as Automation User"),
			frappe.PermissionError,
		)
