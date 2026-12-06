import frappe
from frappe.desk.form.activity import get_author_info

from crm.api.record import get_activities
from crm.fcrm.doctype.crm_call_log.crm_call_log import parse_call_log

NOTE_FIELDS = ["title", "content", "pinned", "pinned_by", "pinned_on"]
TASK_FIELDS = ["title", "description", "status", "priority", "start_date", "due_date", "assigned_to"]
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
	call_links = get_call_links(calls)
	return [
		*get_rows("call", calls),
		*get_note_rows(doc, call_links["FCRM Note"]),
		*get_task_rows(doc, call_links["CRM Task"]),
	]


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


def get_call_links(calls: list[dict]) -> dict[str, list[str]]:
	"""The notes and tasks added on these calls, by doctype."""
	links = {"FCRM Note": [], "CRM Task": []}
	for call in calls:
		if call.note:
			links["FCRM Note"].append(call.note)
	if calls:
		for link in frappe.get_all(
			"Dynamic Link",
			filters={
				"parenttype": "CRM Call Log",
				"parent": ["in", [call.name for call in calls]],
				"link_doctype": ["in", list(links)],
			},
			fields=["link_doctype", "link_name"],
		):
			links[link.link_doctype].append(link.link_name)
	return links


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
	if names := set(names) - {record.name for record in records}:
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
