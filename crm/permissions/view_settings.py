# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe

MANAGER_ROLES = {"Sales Manager", "System Manager"}
GUARDED_PTYPES = {"create", "write", "delete"}


def has_permission(doc, ptype: str, user: str | None = None) -> bool:
	"""Anyone may read a CRM View Settings row; only managers change a row that is not the user's own.

	A row with no user (the site default or a public view) is everyone's, so only managers change it.
	"""
	user = user or frappe.session.user
	if ptype not in GUARDED_PTYPES or MANAGER_ROLES.intersection(frappe.get_roles(user)):
		return True
	return is_own_private_view(doc, user)


def is_own_private_view(doc, user: str) -> bool:
	"""Checks the stored user too, so a save cannot take a row over by setting its user."""
	if doc.public or not doc.user or doc.user != user:
		return False
	return doc.is_new() or frappe.db.get_value(doc.doctype, doc.name, "user") == user
