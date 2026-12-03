# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe import _


def require_author_limits(doc, method=None):
	"""frappe holds a non-System Manager's flow to its author's permissions. On a frappe that
	does not, only a System Manager may save a flow."""
	if is_system_manager() or engine_limits_authors():
		return
	frappe.throw(
		_("Update Frappe to let users without System Manager build automations"), frappe.PermissionError
	)


def engine_limits_authors() -> bool:
	from frappe.automation_engine.actions import base

	return hasattr(base, "is_trusted_flow")


def get_run_permission_query_conditions(user: str | None = None) -> str:
	user = user or frappe.session.user
	if is_system_manager(user):
		return ""
	return (
		"`tabAutomation Run`.`automation` in "
		f"(select name from `tabAutomation Flow` where owner = {frappe.db.escape(user)})"
	)


def has_run_permission(doc, ptype: str, user: str | None = None) -> bool:
	user = user or frappe.session.user
	return is_system_manager(user) or frappe.db.get_value("Automation Flow", doc.automation, "owner") == user


def is_system_manager(user: str | None = None) -> bool:
	return "System Manager" in frappe.get_roles(user)
