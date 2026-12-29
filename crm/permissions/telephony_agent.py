# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe

MANAGER_ROLES = {"Sales Manager", "System Manager"}


def get_permission_query_conditions(user: str | None = None) -> str:
	user = user or frappe.session.user
	if is_manager(user):
		return ""
	return f"`tabCRM Telephony Agent`.`user` = {frappe.db.escape(user)}"


def has_permission(doc, ptype: str, user: str | None = None) -> bool:
	"""The row routes a user's calls, so only that user and managers may use it."""
	user = user or frappe.session.user
	return is_manager(user) or is_own_row(doc, user)


def is_manager(user: str) -> bool:
	return bool(MANAGER_ROLES.intersection(frappe.get_roles(user)))


def is_own_row(doc, user: str) -> bool:
	"""Checks the stored user too, so a save cannot take a row over by setting its user."""
	if doc.user != user:
		return False
	return doc.is_new() or frappe.db.get_value(doc.doctype, doc.name, "user") == user
