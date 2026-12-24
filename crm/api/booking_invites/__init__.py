from typing import Literal

import frappe

from crm.api.booking_invites import invites

RecordDoctype = Literal["CRM Lead", "CRM Deal"]


@frappe.whitelist(methods=["GET"])
def hosted_pages() -> list[dict]:
	"""Return the enabled booking pages the user hosts, as [{name, title, duration}]."""
	return invites.hosted_pages()


@frappe.whitelist(methods=["POST"])
def create(doctype: RecordDoctype, name: str, booking_page: str) -> dict:
	"""Return the user's booking link onto one lead or deal, from one page.

	Returns {name, url, expires_on, shared_by}. The user's open, unexpired link for the
	same record and page is returned again; otherwise a new one is made. shared_by is
	"", Copy or Email. Needs write access to the record, the user must host the enabled
	page, and the record must have an email.
	doctype: CRM Lead or CRM Deal.
	name: the lead or deal.
	booking_page: a CRM Booking Page the user hosts.
	"""
	return invites.create_invite(doctype, name, booking_page)


@frappe.whitelist(methods=["POST"])
def mark_shared(name: str) -> dict:
	"""Mark an invite as shared by copy, after a copy by hand. Returns {}.

	Needs write access to the invite's record.
	name: the CRM Booking Invite.
	"""
	return invites.mark_copied(name)


@frappe.whitelist(methods=["POST"])
def revoke(name: str) -> dict:
	"""Stop an open booking link from working. Returns {status}.

	The host's other open links onto the same record from the same page stop too.
	Needs to be the link's host, or a user who sees all bookings.
	name: the CRM Booking Invite.
	"""
	return invites.revoke_invite(name)
