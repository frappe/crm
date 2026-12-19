from typing import Literal

import frappe
from frappe import _
from frappe.utils import add_to_date, escape_html, get_datetime, now_datetime

CALL_STATUSES = Literal["Completed", "No Answer", "Busy", "Failed", "Canceled"]


@frappe.whitelist(methods=["POST"])
def log_call(
	reference_doctype: Literal["CRM Lead", "CRM Deal"],
	reference_name: str,
	direction: Literal["Outgoing", "Incoming"],
	duration_minutes: float,
	note: str | None = None,
	status: CALL_STATUSES = "Completed",
	start_time: str | None = None,
	customer_number: str | None = None,
) -> dict:
	"""Log a phone call made outside CRM's telephony on a lead or deal.

	Returns {call_log, note, from, to}: the CRM Call Log's name, the FCRM Note made from `note`
	or None, and the numbers saved. The user's side is their telephony agent number, then the
	mobile or phone on their user. The customer's side is the record's mobile or phone, then
	its primary contact's.
	reference_doctype: "CRM Lead" or "CRM Deal".
	reference_name: the lead's or deal's name, such as CRM-DEAL-2026-00012.
	direction: "Outgoing" when the user called, "Incoming" when the customer called.
	duration_minutes: how long the call lasted, in minutes.
	note: what was discussed; saved as a note on the record and linked to the call.
	status: the call's outcome.
	start_time: when the call started, such as "2026-12-01 10:30"; defaults to now minus the duration.
	customer_number: the customer's number, when the record has none or the call used another.
	"""
	record = frappe.get_doc(reference_doctype, reference_name)
	record.check_permission("read")
	user = frappe.session.user
	customer = customer_number or get_customer_number(record)
	ours = get_user_number(user)
	started = (
		get_datetime(start_time) if start_time else add_to_date(now_datetime(), minutes=-duration_minutes)
	)
	note_name = add_call_note(record, note) if note else None
	outgoing = direction == "Outgoing"
	call = frappe.get_doc(
		{
			"doctype": "CRM Call Log",
			"type": direction,
			"status": status,
			"telephony_medium": "Manual",
			"from": ours if outgoing else customer,
			"to": customer if outgoing else ours,
			"caller": user if outgoing else None,
			"receiver": None if outgoing else user,
			"duration": round(duration_minutes * 60),
			"start_time": started,
			"end_time": add_to_date(started, minutes=duration_minutes),
			"note": note_name,
			"reference_doctype": reference_doctype,
			"reference_docname": reference_name,
		}
	).insert()
	return {"call_log": call.name, "note": note_name, "from": call.get("from"), "to": call.to}


def get_customer_number(record) -> str:
	"""The record's mobile or phone, then its primary contact's; refuses when there is none."""
	number = record.get("mobile_no") or record.get("phone")
	if not number and record.doctype == "CRM Deal":
		contact = next((row.contact for row in record.get("contacts") or [] if row.is_primary), None)
		if contact:
			number = frappe.db.get_value("Contact", contact, "mobile_no") or frappe.db.get_value(
				"Contact", contact, "phone"
			)
	if not number:
		frappe.throw(
			_("{0} {1} has no phone number. Pass customer_number with the number the call used.").format(
				_(record.doctype), record.name
			),
			title=_("No Customer Number"),
		)
	return number


def get_user_number(user: str) -> str:
	"""The user's telephony agent number, then the mobile or phone on their user; refuses when there is none."""
	number = frappe.db.get_value("CRM Telephony Agent", {"user": user}, "mobile_no")
	number = (
		number or frappe.db.get_value("User", user, "mobile_no") or frappe.db.get_value("User", user, "phone")
	)
	if not number:
		frappe.throw(
			_(
				"User {0} has no phone number. Set a mobile number on the user or in CRM telephony settings."
			).format(user),
			title=_("No User Number"),
		)
	return number


def add_call_note(record, note: str) -> str:
	return (
		frappe.get_doc(
			{
				"doctype": "FCRM Note",
				"title": note[:60],
				"content": f"<p>{escape_html(note)}</p>",
				"reference_doctype": record.doctype,
				"reference_docname": record.name,
			}
		)
		.insert()
		.name
	)
