"""Booking from a rep's link: onto the invite's lead or deal, with the rep who sent it.

The guest is whoever the record says, never what the request says, so a link can only
ever book onto the record it was made for."""

from datetime import timedelta

import frappe
from frappe import _

from crm.api.booking import (
	SlotUnavailableError,
	available_slots,
	check_booking_limits,
	clean_form_values,
	guest_email,
	guest_full_name,
	host_links,
	link_locks,
	lock_hosts,
	make_booking,
	parse_utc,
	public_booking,
)
from crm.api.booking_invites.invites import converted_deal_of, get_open_invite, publish_invite_update
from crm.api.record import get_open_assignees

IDENTITY_FIELDS = ("first_name", "last_name", "email")
RECORD_FIELDS = ("reference_doctype", "reference_docname", "lead", "deal")


def book_invite(route: str, token: str, start: str, values: dict, timezone: str | None = None) -> dict:
	invite = get_open_invite(token, route)
	page = frappe.get_doc("CRM Booking Page", invite.booking_page)
	record = invited_record(invite)
	email = guest_email(record.email)
	identity = {"first_name": record.first_name, "last_name": record.last_name, "email": email}
	doc_values, answers = clean_form_values(page, guest_answers(values), fixed=identity)

	start_utc = parse_utc(start)
	end_utc = start_utc + timedelta(minutes=page.duration)
	lock_hosts([invite.host, email, *link_locks(host_links(page, [invite.host]).values())])
	# lock_hosts commits outside tests, so the row lock and its re-check come after it
	invite = get_open_invite(token, route, for_update=True)
	check_booking_limits(page, email)
	if not available_slots(page, start_utc, end_utc, [invite.host]).get(start_utc):
		frappe.throw(_("That time was just taken. Please pick another one."), exc=SlotUnavailableError)

	guest = {
		"guest_name": guest_full_name(identity, email),
		"guest_email": email,
		"guest_phone": record.get("mobile_no"),
	}
	booking = make_booking(
		page,
		invite.host,
		start_utc,
		guest,
		(record.doctype, record.name),
		answers,
		timezone,
		{**doc_values, **identity},
		attendees=assignee_attendees(record, invite.host),
	)
	invite.db_set({"status": "Booked", "booking": booking.name})
	publish_invite_update(invite)
	return public_booking(booking, page, frappe.get_doc("Event", booking.event))


def invited_page_and_host(token: str, route: str) -> tuple:
	invite = get_open_invite(token, route)
	return frappe.get_doc("CRM Booking Page", invite.booking_page), invite.host


def invited_record(invite):
	"""The invite's lead or deal; a lead converted since follows to its deal."""
	if deal := converted_deal_of(invite.reference_doctype, invite.reference_docname):
		return frappe.get_doc("CRM Deal", deal)
	return frappe.get_doc(invite.reference_doctype, invite.reference_docname)


def guest_answers(values: dict) -> dict:
	return {k: v for k, v in values.items() if k not in IDENTITY_FIELDS + RECORD_FIELDS}


def assignee_attendees(record, host: str) -> list[dict]:
	users = sorted(set(get_open_assignees(record.doctype, record.name)) - {host})
	emails = frappe.get_all("User", filters={"name": ["in", users or [""]]}, pluck="email")
	return [
		{"email": email, "reference_doctype": record.doctype, "reference_docname": record.name}
		for email in sorted(e for e in emails if e)
	]
