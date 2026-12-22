# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe.model.document import Document

from crm.fcrm.doctype.crm_booking.crm_booking import has_permission as booking_has_permission
from crm.fcrm.doctype.crm_booking.crm_booking import hosted_or_on_readable_record, sees_all_bookings


class CRMBookingInvite(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		booking: DF.Link | None
		booking_page: DF.Link
		expires_on: DF.Datetime
		host: DF.Link
		reference_docname: DF.DynamicLink
		reference_doctype: DF.Link
		revoked_by: DF.Link | None
		revoked_on: DF.Datetime | None
		shared: DF.Check
		shared_by: DF.Literal["", "Copy", "Email"]
		status: DF.Literal["Open", "Booked", "Revoked"]
		token: DF.Password | None
		token_hash: DF.Data | None
	# end: auto-generated types

	pass


def get_permission_query_conditions(user=None):
	return hosted_or_on_readable_record("CRM Booking Invite", user)


def has_permission(doc, ptype, user=None):
	"""Read as for bookings. Other rights only for managers who see all: the API makes and
	changes links, after checking write on the record."""
	if ptype != "read":
		return sees_all_bookings(user or frappe.session.user)
	return booking_has_permission(doc, ptype, user)
