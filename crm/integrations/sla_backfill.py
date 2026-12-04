from collections import defaultdict
from datetime import datetime

import frappe
from frappe.utils import cint, get_datetime

from crm.integrations.sla import record_phones
from crm.utils import normalize_phone

BATCH_SIZE = 500
SLA_DOCTYPES = ("CRM Lead", "CRM Deal")


def credit_past_call_responses() -> tuple[int, int, int]:
	"""Credit past telephony calls as the first response of Failed SLAs, committing per batch.
	Return how many records were checked, credited and turned Fulfilled."""
	checked = credited = fulfilled = 0
	for doctype in SLA_DOCTYPES:
		for records in failed_record_batches(doctype):
			calls = past_calls(doctype, [record.name for record in records])
			for record in records:
				status = credit_earliest_call(doctype, record, calls.get(record.name, []))
				credited += status is not None
				fulfilled += status == "Fulfilled"
			checked += len(records)
			frappe.db.commit()  # nosemgrep
	return checked, credited, fulfilled


def failed_record_batches(doctype: str):
	last = ""
	while records := frappe.get_all(
		doctype,
		filters={"sla": ["is", "set"], "sla_status": "Failed", "name": [">", last]},
		fields=["name", "sla", "sla_creation"],
		order_by="name asc",
		limit=BATCH_SIZE,
	):
		yield records
		last = records[-1].name


def past_calls(doctype: str, names: list[str]) -> dict[str, list[tuple[datetime, str]]]:
	"""Calls that connected (a recording exists; the stored duration includes ringing), by record,
	earliest first."""
	CallLog = frappe.qb.DocType("CRM Call Log")
	Link = frappe.qb.DocType("Dynamic Link")
	min_seconds = cint(frappe.db.get_single_value("FCRM Settings", "sla_min_call_seconds"))
	rows = (
		frappe.qb.from_(CallLog)
		.left_join(Link)
		.on(
			(Link.parent == CallLog.name)
			& (Link.parenttype == "CRM Call Log")
			& (Link.link_doctype == doctype)
		)
		.select(
			CallLog.to,
			CallLog.start_time,
			CallLog.creation,
			CallLog.reference_doctype,
			CallLog.reference_docname,
			Link.link_name,
		)
		.where(
			(CallLog.type == "Outgoing")
			& (CallLog.status == "Completed")
			& CallLog.telephony_medium.isin(["Twilio", "Exotel"])
			& CallLog.recording_url.isnotnull()
			& (CallLog.recording_url != "")
			& (CallLog.duration >= min_seconds)
			& (
				((CallLog.reference_doctype == doctype) & CallLog.reference_docname.isin(names))
				| Link.link_name.isin(names)
			)
		)
	).run(as_dict=True)

	calls = defaultdict(set)
	for row in rows:
		started = get_datetime(row.start_time or row.creation)
		if row.reference_doctype == doctype and row.reference_docname in names:
			calls[row.reference_docname].add((started, row.to))
		if row.link_name in names:
			calls[row.link_name].add((started, row.to))
	return {name: sorted(record_calls) for name, record_calls in calls.items()}


def credit_earliest_call(doctype: str, record, calls: list[tuple[datetime, str]]) -> str | None:
	"""Record the earliest matching call as the first response. Return the new SLA status, or None."""
	sla_creation = get_datetime(record.sla_creation) if record.sla_creation else None
	calls = [(started, to) for started, to in calls if sla_creation and started >= sla_creation]
	if not calls or not frappe.db.exists("CRM Service Level Agreement", record.sla):
		return None

	phones = record_phones(doctype, record.name)
	started = next((started for started, to in calls if normalize_phone(to) in phones), None)
	if not started:
		return None

	doc = frappe.get_doc(doctype, record.name)
	if not frappe.get_cached_doc("CRM Service Level Agreement", record.sla).record_response(doc, started):
		return None
	return doc.sla_status
