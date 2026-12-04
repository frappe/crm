import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime

import frappe
from frappe.utils import cint

from crm.utils import normalize_phone

RETRY_DELAYS = (2, 4, 8)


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
	"""Record the call as the SLA first response of each linked lead/deal it was made to.
	Return the names of the records whose SLA changed."""
	if not qualifies(call):
		return []

	target = normalize_phone(call.to)
	references = frappe.get_doc("CRM Call Log", call.call_log).get_crm_references()
	return [
		docname
		for doctype, docname in references.items()
		if frappe.db.get_value(doctype, docname, "sla")
		and target in record_phones(doctype, docname)
		and record_response(doctype, docname, call.answered_at)
	]


def fetch_with_retries(fetch: Callable, errors: tuple[type[Exception], ...], error_title: str):
	"""Call `fetch`, retrying provider errors with backoff. Log and return None once retries run out."""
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
	"""Normalized phones of the record and of the contacts linked to it."""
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
