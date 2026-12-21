import json

import frappe
from frappe import _
from frappe.desk.form.activity import get_author_info
from frappe.utils import format_datetime, format_duration, get_datetime, get_user_date_format, now_datetime

from crm.api.record import get_activities
from crm.fcrm.doctype.crm_call_log.crm_call_log import (
	get_linked_names,
	get_list_links,
	get_summary_shape,
	parse_call_log,
)

NOTE_FIELDS = ["title", "content", "pinned", "pinned_by", "pinned_on"]
TASK_FIELDS = [
	"title",
	"description",
	"status",
	"priority",
	"start_date",
	"due_date",
	"all_day",
	"assigned_to",
]
CALL_FIELDS = [
	"caller",
	"receiver",
	"from",
	"to",
	"duration",
	"start_time",
	"end_time",
	"status",
	"type",
	"recording_url",
	"note",
	"reference_doctype",
	"reference_docname",
]
# SLA fields whose changes the timeline shows as "sla" rows instead
SLA_TRACKING_FIELDS = [
	"sla_creation",
	"response_by",
	"first_responded_on",
	"first_response_time",
	"last_responded_on",
	"last_response_time",
	"sla_status",
	"rolling_responses",
]
# another record's rows that say nothing about this one: its last edit and who viewed it
OTHER_RECORD_SUBTYPES_LEFT_OUT = {"edited", "view"}


def get_note_rows(doc, names=()) -> list[dict]:
	"""Timeline rows of type "note" for a record's FCRM Notes, and the notes named, for a controller's get_additional_activities."""
	return get_reference_rows(doc, "note", "FCRM Note", NOTE_FIELDS, names)


def get_task_rows(doc, names=()) -> list[dict]:
	"""Timeline rows of type "task" for a record's CRM Tasks, and the tasks named, for a controller's get_additional_activities."""
	return get_reference_rows(doc, "task", "CRM Task", TASK_FIELDS, names)


def get_call_note_and_task_rows(doc) -> list[dict]:
	"""Rows for a record's calls, notes and tasks; notes and tasks added on one of its calls count too."""
	calls = get_calls(doc)
	links = get_list_links([call.name for call in calls])
	for call in calls:
		call.update(get_summary_shape(call, links.get(call.name, [])))
	call_links = get_call_links(calls, links)
	note_rows = get_note_rows(doc, call_links["FCRM Note"])
	readable_notes = {row["data"].name for row in note_rows}
	for call in calls:
		# its note field, else the first note linked to it (add_note_to_call_log links one), if the user can read it
		note_names = get_linked_names(call.note, links.get(call.name, []))[0]
		call.note = next((name for name in note_names if name in readable_notes), None)
	return [
		*get_rows("call", calls),
		*note_rows,
		*get_note_pin_rows(note_rows),
		*get_task_rows(doc, call_links["CRM Task"]),
	]


def get_note_pin_rows(note_rows: list[dict]) -> list[dict]:
	"""Rows of type "note_pin" for each time one of these notes was pinned or unpinned."""
	titles = {row["data"].name: row["data"].title for row in note_rows}
	pins = get_note_pins(list(titles))
	user_info: dict = {}
	frappe.utils.add_user_info({version.owner for version, _pinned in pins}, user_info)
	return [
		{
			"type": "note_pin",
			"key": f"note_pin:{version.name}",
			"timestamp": str(version.creation),
			"author": get_author_info(version.owner, user_info),
			"data": {"name": version.docname, "title": titles[version.docname], "pinned": pinned},
		}
		for version, pinned in pins
	]


def get_note_pins(notes: list[str]) -> list[tuple[dict, bool]]:
	"""Each pin or unpin of these FCRM Notes: the Version crm.api.activity.pin_note added, and whether it pinned."""
	if not notes:
		return []
	versions = frappe.get_all(
		"Version",
		filters={"ref_doctype": "FCRM Note", "docname": ["in", notes], "data": ["like", '%"pinned"%']},
		fields=["name", "docname", "owner", "creation", "data"],
	)
	pins = []
	for version in versions:
		changed = json.loads(version.data).get("changed", [])
		pinned = next((change[2] for change in changed if change[0] == "pinned"), None)
		if pinned is not None:
			pins.append((version, bool(int(pinned))))
	return pins


def get_calls(doc) -> list[dict]:
	"""The CRM Call Logs that point at the record or link to it, if the user can read them."""
	if not frappe.has_permission("CRM Call Log", "read"):
		return []
	fields = ["name", "owner", "creation", "modified", *CALL_FIELDS]
	referenced = frappe.get_list(
		"CRM Call Log",
		filters={"reference_doctype": doc.doctype, "reference_docname": doc.name},
		fields=fields,
	)
	linked = frappe.get_list(
		"CRM Call Log",
		filters=[
			["Dynamic Link", "link_doctype", "=", doc.doctype],
			["Dynamic Link", "link_name", "=", doc.name],
		],
		fields=fields,
		distinct=True,
	)
	calls = {call.name: call for call in referenced + linked}
	return [parse_call_log(call) for call in calls.values()]


def get_call_links(calls: list[dict], links: dict[str, list]) -> dict[str, list[str]]:
	"""The notes and tasks added on these calls, by doctype; `links` is get_list_links for the calls."""
	call_links = {"FCRM Note": [], "CRM Task": []}
	for call in calls:
		if call.note:
			call_links["FCRM Note"].append(call.note)
		for link in links.get(call.name, []):
			if link.link_doctype in call_links:
				call_links[link.link_doctype].append(link.link_name)
	return call_links


def get_reference_rows(doc, row_type: str, reference_doctype: str, fields: list[str], names=()) -> list[dict]:
	"""Rows for the records that point at this doctype and name, and the records named, if the user can read them."""
	if not frappe.has_permission(reference_doctype, "read"):
		return []
	fields = ["name", "owner", "creation", "modified", *fields]
	records = frappe.get_list(
		reference_doctype,
		filters={"reference_doctype": doc.doctype, "reference_docname": doc.name},
		fields=fields,
	)
	# a Dynamic Link holds an autoincrement name, such as a CRM Task's, as a string
	if names := {str(name) for name in names} - {str(record.name) for record in records}:
		records += frappe.get_list(reference_doctype, filters={"name": ["in", list(names)]}, fields=fields)
	return get_rows(row_type, records)


def get_rows(row_type: str, records: list[dict]) -> list[dict]:
	user_info: dict = {}
	frappe.utils.add_user_info({record.owner for record in records}, user_info)
	return [
		{
			"type": row_type,
			"key": f"{row_type}:{record.name}",
			"timestamp": str(record.creation),
			"author": get_author_info(record.owner, user_info),
			"data": record,
		}
		for record in records
	]


def get_other_record_rows(doctype: str, name: str, known_keys=()) -> list[dict]:
	"""Another record's timeline rows, each tagged with `from_record`, for a controller that shows them too.

	Returns nothing when the user cannot read that record. Rows whose own key is in
	`known_keys`, such as a call linked to both records, are left out.
	"""
	if not frappe.has_permission(doctype, "read", name):
		return []
	return [
		{
			**row,
			"key": f"{doctype}:{name}:{row['key']}",
			"from_record": {"doctype": doctype, "name": name},
		}
		for row in get_activities(doctype, name)["activities"]
		if row["key"] not in known_keys
		and (row.get("data") or {}).get("subtype") not in OTHER_RECORD_SUBTYPES_LEFT_OUT
	]


def get_sla_rows(doc, since=None) -> list[dict]:
	"""Timeline rows of type "sla" built from the record's SLA fields: the start, each response and a missed deadline.

	Built at read time, since Versions miss most SLA changes. Rows dated before `since` are left
	out. Returns nothing without an SLA, or when the user cannot read the SLA fields.
	"""
	if not (doc.get("sla") and doc.get("sla_creation")) or not doc.has_permlevel_access_to("sla_status"):
		return []
	rows = [
		get_sla_started_row(doc),
		*get_sla_response_rows(doc),
		*get_sla_reply_due_rows(doc),
		*get_sla_overdue_rows(doc),
	]
	return [sla_row(doc, **row) for row in rows if not since or row["at"] >= get_datetime(since)]


def get_sla_started_row(doc) -> dict:
	due = get_first_response_due(doc)
	text = (
		_("{0} started, first response due by {1}").format(doc.sla, format_due(due))
		if due
		else _("{0} started").format(doc.sla)
	)
	# with no response yet, the UI shows the time left to an open deadline
	responded_on = doc.first_responded_on and get_datetime(doc.first_responded_on)
	return {
		"event": "started",
		"at": get_datetime(doc.sla_creation),
		"text": text,
		"due": due,
		"responded_on": responded_on,
	}


def format_due(due) -> str:
	"""The deadline in the user's date format, to the minute."""
	return format_datetime(due, get_user_date_format().replace("mm", "MM") + " HH:mm")


def get_first_response_due(doc):
	"""`response_by`, unless rolling responses moved it on to the latest deadline."""
	if doc.response_by and not doc.get("rolling_responses"):
		return get_datetime(doc.response_by)


def get_sla_response_rows(doc) -> list[dict]:
	if not doc.first_responded_on:
		return []
	first = get_datetime(doc.first_responded_on)
	due = get_first_response_due(doc)
	rolling = doc.get("rolling_responses") or []
	late_by = (first - due).total_seconds() if due and first > due else None
	late = bool(late_by) or bool(rolling and rolling[0].status == "Failed")
	took = format_duration(
		doc.first_response_time or (first - get_datetime(doc.sla_creation)).total_seconds()
	)
	if late_by:
		text = _("First response after {0}, late by {1}").format(took, format_duration(late_by))
	elif late:
		text = _("First response after {0}, past the deadline").format(took)
	else:
		text = _("First response after {0}, within the SLA").format(took)
	rows = [
		{
			"event": "first_response",
			"at": first,
			"text": text,
			"responded_on": first,
			"late": late,
			"late_by": late_by,
		}
	]
	for response in rolling:
		at = get_datetime(response.responded_on)
		if at == first:
			continue
		late = response.status == "Failed"
		text = _("Replied after the deadline") if late else _("Replied within the SLA")
		rows.append(
			{
				"event": "response",
				"at": at,
				"text": text,
				"responded_on": at,
				"late": late,
				"key": response.idx,
			}
		)
	return rows


def get_sla_reply_due_rows(doc) -> list[dict]:
	"""A row at an open rolling deadline while the customer waits; once it passes, the overdue row takes its place."""
	due = doc.response_by and get_datetime(doc.response_by)
	if not due or due < now_datetime() or not doc.first_responded_on or not is_waiting_on_reply(doc, due):
		return []
	text = _("Customer waiting for a reply, due by {0}").format(format_due(due))
	return [{"event": "reply_due", "at": due, "text": text, "due": due}]


def is_waiting_on_reply(doc, due) -> bool:
	"""On a rolling SLA, the customer wrote after the last response and waits for a reply due at `due`."""
	return bool(
		doc.get("rolling_responses")
		and doc.sla_status in ("Rolling Response Due", "Failed")
		and doc.last_responded_on
		and get_datetime(doc.last_responded_on) < due
	)


def get_sla_overdue_rows(doc) -> list[dict]:
	"""A row at the deadline when it passed with no response; rolling SLAs wait on the latest customer message."""
	due = doc.response_by and get_datetime(doc.response_by)
	if not due or due >= now_datetime():
		return []
	if not doc.first_responded_on:
		text = _("First response deadline passed")
	elif is_waiting_on_reply(doc, due):
		text = _("Response deadline passed")
	else:
		return []
	late_by = (now_datetime() - due).total_seconds()
	return [{"event": "overdue", "at": due, "text": text, "due": due, "late": True, "late_by": late_by}]


def sla_row(doc, event: str, at, text: str, key: int | None = None, **data) -> dict:
	return {
		"type": "sla",
		"key": f"sla:{event}" + (f":{key}" if key else ""),
		"timestamp": str(at),
		"author": None,
		"data": {
			"event": event,
			"text": text,
			"sla": doc.sla,
			"due": data.get("due") and str(data["due"]),
			"responded_on": data.get("responded_on") and str(data["responded_on"]),
			"late": data.get("late", False),
			"late_by": data.get("late_by"),
		},
	}
