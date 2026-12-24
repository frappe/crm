# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe.model.document import Document

from crm.permissions.org_hierarchy import (
	_in_hierarchy,
	get_deal_permission_query_conditions,
	get_lead_permission_query_conditions,
	hierarchy_enabled,
)


class CRMBooking(Document):
	def validate(self):
		if self.is_new() or self.has_value_changed("starts_on"):
			from crm.api.booking import reminder_already_due

			# a new time gets its own reminder, unless it's already too close
			self.reminder_sent = int(reminder_already_due(self))

	def on_update(self):
		if self.status == "Cancelled" and self.has_value_changed("status"):
			from crm.api.booking_invites.invites import reopen_invite_of

			reopen_invite_of(self.name)


def sees_all_bookings(user: str) -> bool:
	"""As for leads: a Sales Manager inside the sales hierarchy sees only their subtree."""
	if user == "Administrator":
		return True
	roles = frappe.get_roles(user)
	if "System Manager" in roles:
		return True
	return "Sales Manager" in roles and not (hierarchy_enabled() and _in_hierarchy(user))


def get_permission_query_conditions(user=None):
	return hosted_or_on_readable_record("CRM Booking", user)


def hosted_or_on_readable_record(doctype: str, user=None) -> str:
	"""A Sales User sees the rows they host, and those on leads and deals they can see."""
	user = user or frappe.session.user
	if sees_all_bookings(user):
		return ""
	lead = get_lead_permission_query_conditions(user) or "1=1"
	deal = get_deal_permission_query_conditions(user) or "1=1"
	return f"""(`tab{doctype}`.host = {frappe.db.escape(user)}
		or (`tab{doctype}`.reference_doctype = 'CRM Lead' and `tab{doctype}`.reference_docname in
			(select `tabCRM Lead`.name from `tabCRM Lead` where {lead}))
		or (`tab{doctype}`.reference_doctype = 'CRM Deal' and `tab{doctype}`.reference_docname in
			(select `tabCRM Deal`.name from `tabCRM Deal` where {deal})))"""


def has_permission(doc, ptype, user=None):
	user = user or frappe.session.user
	if sees_all_bookings(user) or doc.host == user:
		return True
	if ptype != "read" or not doc.reference_docname:
		return False
	return frappe.has_permission(doc.reference_doctype, "read", doc.reference_docname, user=user)
