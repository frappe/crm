import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime

import frappe
from frappe.model.document import Document
from frappe.utils import cint, get_datetime, now_datetime

from crm.utils import normalize_phone

RETRY_DELAYS = (2, 4, 8)
STATUS_SOURCE_FIELDS = (
	"communication_status_source",
	"communication_status_set_by",
	"communication_status_set_on",
)
# set only by the SLA and the status change, never by the user's save
SERVER_SET_FIELDS = (
	"sla_creation",
	"response_by",
	"first_responded_on",
	"first_response_time",
	"last_responded_on",
	"last_response_time",
	"sla_status",
	"rolling_responses",
	*STATUS_SOURCE_FIELDS,
)


@dataclass(frozen=True)
class VerifiedCall:
	"""A call as the telephony provider's API reports it. Never build one from a webhook body."""

	call_log: str
	to: str
	answered_at: datetime
	talk_seconds: int
	completed: bool
	outgoing: bool


def record_call_response(call: VerifiedCall) -> list[str]:
	if not qualifies(call):
		return []

	target = normalize_phone(call.to)
	call_log = frappe.get_doc("CRM Call Log", call.call_log)
	references = call_log.get_crm_references()
	credited = []
	for doctype, docname in references.items():
		if not frappe.db.get_value(doctype, docname, "sla") or target not in record_phones(doctype, docname):
			continue
		if record_response(doctype, docname, call.answered_at):
			credited.append(docname)
		mark_replied_by_call(doctype, docname, call.answered_at, call_log.caller)
	return credited


def mark_replied_by_call(doctype: str, docname: str, answered_at: datetime, caller: str | None):
	"""A verified call is a reply, unless the customer wrote again after it."""
	if not frappe.db.get_single_value("FCRM Settings", "auto_mark_replied_on_response"):
		return
	last_inbound_at = frappe.db.get_value(doctype, docname, "last_inbound_at")
	if not last_inbound_at or get_datetime(last_inbound_at) <= get_datetime(answered_at):
		set_communication_status(doctype, docname, "Replied", "Call", caller, answered_at)


def fetch_with_retries(fetch: Callable, errors: tuple[type[Exception], ...], error_title: str):
	for delay in (*RETRY_DELAYS, None):
		try:
			return fetch()
		except errors:
			if delay is None:
				frappe.log_error(title=error_title)
				return None
			time.sleep(delay)


def qualifies(call: VerifiedCall) -> bool:
	min_seconds = cint(frappe.db.get_single_value("FCRM Settings", "sla_min_call_seconds"))
	return call.outgoing and call.completed and call.talk_seconds >= min_seconds


def record_phones(doctype: str, docname: str) -> set[str]:
	numbers = list(frappe.db.get_value(doctype, docname, ["mobile_no", "phone"]))
	if doctype == "CRM Deal":
		numbers += contact_phones(deal_contacts(docname))
	return {normalize_phone(number) for number in numbers if number}


def deal_contacts(deal: str) -> set[str]:
	contacts = set(frappe.get_all("CRM Contacts", filters={"parent": deal}, pluck="contact"))
	contacts.add(frappe.db.get_value("CRM Deal", deal, "contact"))
	return contacts - {None, ""}


def contact_phones(contacts: set[str]) -> list[str]:
	if not contacts:
		return []
	rows = frappe.get_all(
		"Contact Phone",
		filters={"parenttype": "Contact", "parent": ["in", list(contacts)]},
		pluck="phone",
	)
	for mobile_no, phone in frappe.get_all(
		"Contact", filters={"name": ["in", list(contacts)]}, fields=["mobile_no", "phone"], as_list=True
	):
		rows += [mobile_no, phone]
	return rows


def record_response(doctype: str, docname: str, at: datetime) -> bool:
	doc = frappe.get_doc(doctype, docname)
	return frappe.get_doc("CRM Service Level Agreement", doc.sla).record_response(doc, at)


def set_communication_status(
	doctype: str, docname: str, status: str, source: str, user: str | None = None, at: datetime | None = None
):
	"""Set the status outside a save, as an email or a call does; the SLA follows it as on a save.
	`source` (Email, WhatsApp or Call), `user` and `at` say what set it; they change on a repeat too."""
	values = dict(zip(STATUS_SOURCE_FIELDS, (source, user, at or now_datetime()), strict=True))
	sla, current = frappe.db.get_value(doctype, docname, ["sla", "communication_status"])
	if current != status and sla:
		doc = frappe.get_doc(doctype, docname)
		frappe.get_doc("CRM Service Level Agreement", sla).apply_communication_status(doc, status)
	elif current != status:
		values["communication_status"] = status
	frappe.db.set_value(doctype, docname, values, update_modified=False)


def set_status_source_by_hand(doc: Document):
	"""A save that changes the status is a change by hand: a person picked it."""
	if doc.is_new() or not doc.has_value_changed("communication_status"):
		return
	doc.update(dict(zip(STATUS_SOURCE_FIELDS, ("Manual", frappe.session.user, now_datetime()), strict=True)))


def keep_server_set_fields(doc: Document):
	"""Undo what a save sent for the SLA and status-source fields; the SLA and the status set them later.
	A record created in a web request starts with them empty, unless it is a deal that copies its
	lead's (`copies_lead_sla`). Server code outside a request, such as a data import, may set them."""
	if not doc.is_new():
		stored = doc.get_latest()
		doc.update({field: copy_value(stored.get(field)) for field in SERVER_SET_FIELDS})
	elif getattr(frappe.local, "request", None) and not doc.flags.copies_lead_sla:
		doc.update({field: [] if field == "rolling_responses" else None for field in SERVER_SET_FIELDS})


def without_server_set_fields(values: dict) -> dict:
	return {field: value for field, value in values.items() if field not in SERVER_SET_FIELDS}


def copy_value(value):
	"""A table's rows as new dicts, so the stored record's rows stay its own."""
	return [row.as_dict() for row in value] if isinstance(value, list) else value
