from collections import defaultdict

import frappe
from frappe.utils import cint, create_batch, get_datetime

from crm.integrations.sla import record_phones, record_response
from crm.utils import normalize_phone

SLA_DOCTYPES = ("CRM Lead", "CRM Deal")
BATCH_SIZE = 500


def execute():
	"""Credit past calls to Failed SLAs. Only recorded calls count: the stored duration includes ringing."""
	calls_by_record = recorded_calls_by_record()
	credited = 0
	for doctype in SLA_DOCTYPES:
		names = [name for record_doctype, name in calls_by_record if record_doctype == doctype]
		for batch in create_batch(names, BATCH_SIZE):
			for record in failed_records(doctype, batch):
				credited += credit_earliest_call(doctype, record, calls_by_record[(doctype, record.name)])
			frappe.db.commit()  # nosemgrep
	print(f"Failed SLAs credited from past calls: {credited}")


def recorded_calls_by_record() -> dict[tuple[str, str], list]:
	calls = frappe.get_all(
		"CRM Call Log",
		filters={
			"type": "Outgoing",
			"status": "Completed",
			"telephony_medium": ["in", ["Twilio", "Exotel"]],
			"recording_url": ["is", "set"],
			"duration": [">=", cint(frappe.db.get_single_value("FCRM Settings", "sla_min_call_seconds"))],
		},
		fields=["name", "to", "start_time", "creation", "reference_doctype", "reference_docname"],
	)
	calls_by_name = {call.name: (get_datetime(call.start_time or call.creation), call.to) for call in calls}

	calls_by_record = defaultdict(set)
	for call in calls:
		if call.reference_doctype in SLA_DOCTYPES and call.reference_docname:
			calls_by_record[(call.reference_doctype, call.reference_docname)].add(calls_by_name[call.name])
	for batch in create_batch(list(calls_by_name), BATCH_SIZE):
		for link in frappe.get_all(
			"Dynamic Link",
			filters={
				"parenttype": "CRM Call Log",
				"parent": ["in", batch],
				"link_doctype": ["in", SLA_DOCTYPES],
			},
			fields=["parent", "link_doctype", "link_name"],
		):
			calls_by_record[(link.link_doctype, link.link_name)].add(calls_by_name[link.parent])
	return {record: sorted(record_calls) for record, record_calls in calls_by_record.items()}


def failed_records(doctype: str, names: list[str]) -> list:
	return frappe.get_all(
		doctype,
		filters={"name": ["in", names], "sla": ["is", "set"], "sla_status": "Failed"},
		fields=["name", "sla", "sla_creation"],
	)


def credit_earliest_call(doctype: str, record, calls: list) -> bool:
	if not record.sla_creation or not frappe.db.exists("CRM Service Level Agreement", record.sla):
		return False

	sla_creation = get_datetime(record.sla_creation)
	phones = record_phones(doctype, record.name)
	for started, to in calls:
		if started >= sla_creation and normalize_phone(to) in phones:
			return record_response(doctype, record.name, started)
	return False
