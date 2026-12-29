# Copyright (c) 2023, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe import _, generate_hash
from frappe.model.document import Document
from frappe.utils import strip_html_tags

from crm.api.interactions import record
from crm.fcrm.doctype.crm_notification.crm_notification import get_record_title
from crm.integrations.api import get_contact_by_phone_number
from crm.utils import seconds_to_duration

CRM_REFERENCES = ("CRM Lead", "CRM Deal")
# get_call_log's fields of the call itself
CALL_LOG_FIELDS = (
	"name",
	"id",
	"type",
	"status",
	"duration",
	"from",
	"to",
	"caller",
	"receiver",
	"telephony_medium",
	"start_time",
	"end_time",
	"creation",
	"recording_url",
)
# get_call_log lists at most this many notes and tasks
LINKED_LIMIT = 50
NOTE_TEXT_LENGTH = 300


class CRMCallLog(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.core.doctype.dynamic_link.dynamic_link import DynamicLink
		from frappe.types import DF

		caller: DF.Link | None
		duration: DF.Duration | None
		end_time: DF.Datetime | None
		id: DF.Data | None
		links: DF.Table[DynamicLink]
		medium: DF.Data | None
		note: DF.Link | None
		receiver: DF.Link | None
		recording_url: DF.SmallText | None
		reference_docname: DF.DynamicLink | None
		reference_doctype: DF.Link | None
		start_time: DF.Datetime | None
		status: DF.Literal[
			"Initiated",
			"Ringing",
			"In Progress",
			"Completed",
			"Failed",
			"Busy",
			"No Answer",
			"Queued",
			"Canceled",
		]
		telephony_medium: DF.Literal["", "Manual", "Twilio", "Exotel"]
		to: DF.Data
		type: DF.Literal["Incoming", "Outgoing"]
	# end: auto-generated types

	def before_insert(self):
		if not self.id:
			self.id = generate_hash(length=12)
		if not self.telephony_medium:
			self.telephony_medium = "Manual"

	def validate(self):
		self.validate_linked_records()

	def validate_linked_records(self):
		"""Those who can read the call also read its notes and tasks, so a user links only notes and tasks they can read."""
		if self.flags.ignore_permissions:
			return
		before = self.get_doc_before_save()
		for doctype, name in get_linked_records_set(self) - get_linked_records_set(before):
			if not frappe.has_permission(doctype, "read", name):
				frappe.throw(
					_("You cannot link {0} {1}, which you cannot open.").format(_(doctype), name),
					frappe.PermissionError,
				)

	def on_update(self):
		if self.type == "Outgoing" and self.status == "Completed":
			at = self.end_time or self.start_time or self.creation
			for doctype, docname in self.get_crm_references().items():
				record(doctype, docname, "Outbound", at)

	@staticmethod
	def default_list_data():
		# the 8 columns and the row actions fit a 1440px window's list
		columns = [
			{
				"label": "Caller",
				"type": "Link",
				"key": "caller",
				"options": "User",
				"width": "9rem",
			},
			{
				"label": "Receiver",
				"type": "Link",
				"key": "receiver",
				"options": "User",
				"width": "9rem",
			},
			{
				"label": "Type",
				"type": "Select",
				"key": "type",
				"width": "6rem",
			},
			{
				"label": "Status",
				"type": "Select",
				"key": "status",
				"width": "7rem",
			},
			{
				"label": "Duration",
				"type": "Duration",
				"key": "duration",
				"width": "6.5rem",
			},
			{
				"label": "From (number)",
				"type": "Data",
				"key": "from",
				"width": "9rem",
			},
			{
				"label": "To (number)",
				"type": "Data",
				"key": "to",
				"width": "9rem",
			},
			{
				"label": "Created On",
				"type": "Datetime",
				"key": "creation",
				"width": "7rem",
			},
		]
		rows = [
			"name",
			"caller",
			"receiver",
			"type",
			"status",
			"duration",
			"from",
			"to",
			"note",
			"recording_url",
			"reference_doctype",
			"reference_docname",
			"telephony_medium",
			"creation",
		]
		return {"columns": columns, "rows": rows}

	@staticmethod
	def get_additional_list_data(calls):
		"""Each row's other party (`_contact`), linked lead or deal (`_reference`), and how many notes
		and tasks its summary lists (`_note_count`, `_task_count`, at most LINKED_LIMIT each).

		A view's rows may leave out the fields this reads, so it reads them itself.
		"""
		names = [call["name"] for call in calls]
		links = get_list_links(names)
		rows = frappe.get_all(
			"CRM Call Log",
			filters={"name": ("in", names)},
			fields=["name", "type", "from", "to", "note", "reference_doctype", "reference_docname"],
		)
		return {row.name: get_list_row_data(row, links.get(row.name, [])) for row in rows}

	def has_link(self, doctype, name):
		for link in self.links:
			if link.link_doctype == doctype and link.link_name == name:
				return True

	def link_with_reference_doc(self, reference_doctype, reference_name):
		if self.has_link(reference_doctype, reference_name):
			return

		self.append("links", {"link_doctype": reference_doctype, "link_name": reference_name})

	def get_crm_references(self) -> dict[str, str]:
		"""Manual logs set the reference; telephony integrations add links."""
		references = {}
		if self.reference_doctype in ("CRM Lead", "CRM Deal") and self.reference_docname:
			references[self.reference_doctype] = self.reference_docname
		for link in self.links:
			if link.link_doctype in ("CRM Lead", "CRM Deal"):
				references.setdefault(link.link_doctype, link.link_name)
		return references

	def as_dict(self, *args, **kwargs):
		d = super().as_dict(*args, **kwargs)
		if d.get("recording_url"):
			d["recording_url_path"] = get_recording_url_path(d.get("name"), d.get("recording_url"))
		return d


def get_recording_url_path(name, recording_url):
	"""Where the browser plays a recording: a file on this site as is, any other through the proxy."""
	if recording_url.startswith(("/files/", "/private/files/")):
		return recording_url
	return f"/api/method/crm.integrations.api.get_recording_url?call_log_name={name}"


def parse_call_log(call):
	call["show_recording"] = False
	if call.get("recording_url"):
		call["recording_url_path"] = get_recording_url_path(call.get("name"), call["recording_url"])
	call["_duration"] = seconds_to_duration(call.get("duration"))
	if call.get("type") == "Incoming":
		call["activity_type"] = "incoming_call"
		contact = get_call_contact(call, call.get("from"))
		receiver = (
			frappe.db.get_values("User", call.get("receiver"), ["full_name", "user_image"])[0]
			if call.get("receiver")
			else [None, None]
		)
		call["_caller"] = {
			"label": contact.get("full_name", "Unknown"),
			"image": contact.get("image"),
		}
		call["_receiver"] = {
			"label": receiver[0],
			"image": receiver[1],
		}
	elif call.get("type") == "Outgoing":
		call["activity_type"] = "outgoing_call"
		contact = get_call_contact(call, call.get("to"))
		caller = (
			frappe.db.get_values("User", call.get("caller"), ["full_name", "user_image"])[0]
			if call.get("caller")
			else [None, None]
		)
		call["_caller"] = {
			"label": caller[0],
			"image": caller[1],
		}
		call["_receiver"] = {
			"label": contact.get("full_name", "Unknown"),
			"image": contact.get("image"),
		}

	return call


def get_call_contact(call, phone_number):
	"""The lead or deal the call points to, or the best match for the number when it
	points to neither. Two records can share a number, so once the call points to a
	record the number is never used to guess who it was."""
	doctype, name = call.get("reference_doctype"), call.get("reference_docname")
	if doctype not in ("CRM Lead", "CRM Deal") or not name:
		return get_contact_by_phone_number(phone_number)

	if not frappe.has_permission(doctype, "read", name):
		return {}

	return get_reference_contact(doctype, name) or {}


def get_reference_contact(doctype, name):
	if doctype == "CRM Lead":
		lead = frappe.db.get_value("CRM Lead", name, ["lead_name", "image"], as_dict=True)
		return lead and {"full_name": lead.lead_name, "image": lead.image}

	contact = frappe.db.get_value(
		"CRM Contacts", {"parenttype": "CRM Deal", "parent": name, "is_primary": 1}, "contact"
	)
	if contact:
		return frappe.db.get_value("Contact", contact, ["full_name", "image"], as_dict=True)

	deal = frappe.db.get_value(
		"CRM Deal", name, ["lead_name", "organization", "organization_name"], as_dict=True
	)
	deal_name = deal and (deal.lead_name or deal.organization or deal.organization_name)
	return deal_name and {"full_name": deal_name}


def get_contact_summary(call) -> dict | None:
	"""The other party's `full_name` and `image`, or None when the number matches no one the user can read."""
	contact = get_call_contact(call, get_other_number(call))
	if not contact.get("full_name"):
		return None
	return {"full_name": contact["full_name"], "image": contact.get("image")}


def get_other_number(call) -> str | None:
	"""The number of the party who is not a CRM user: the caller's on an incoming call."""
	return call.get("from") if call.get("type") == "Incoming" else call.get("to")


def get_list_links(names: list[str]) -> dict[str, list]:
	"""Each call log's lead, deal, note and task links, in order, by call log name."""
	if not names:
		return {}
	links = frappe.get_all(
		"Dynamic Link",
		filters={
			"parenttype": "CRM Call Log",
			"parent": ("in", names),
			"link_doctype": ("in", (*CRM_REFERENCES, "FCRM Note", "CRM Task")),
		},
		fields=["parent", "link_doctype", "link_name"],
		order_by="idx asc",
	)
	by_call = {}
	for link in links:
		by_call.setdefault(link.parent, []).append(link)
	return by_call


def get_list_row_data(call, links: list) -> dict:
	"""A list row's `_contact`, `_reference`, `_note_count` and `_task_count`."""
	return {"_contact": get_contact_summary(call), **get_summary_shape(call, links)}


def get_summary_shape(call, links: list) -> dict:
	"""What a call's summary skeleton draws from: `_reference`, `_note_count` and `_task_count`."""
	note_names, task_names = get_linked_names(call.get("note"), links)
	return {
		"_reference": get_list_reference(call, links),
		"_note_count": min(len(note_names), LINKED_LIMIT),
		"_task_count": min(len(task_names), LINKED_LIMIT),
	}


def get_list_reference(call, links: list) -> dict | None:
	"""The call's own lead or deal, else the first one it links to."""
	if call.get("reference_doctype") in CRM_REFERENCES and call.get("reference_docname"):
		return {"doctype": call.get("reference_doctype"), "name": call.get("reference_docname")}
	for link in links:
		if link.link_doctype in CRM_REFERENCES:
			return {"doctype": link.link_doctype, "name": link.link_name}
	return None


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_call_log(name: str) -> dict:
	"""A call log with its other party, lead or deal, notes and tasks.

	name: the CRM Call Log's name.

	Returns the call's fields (`type`, `status`, `duration` in seconds, `from`, `to`, `caller`,
	`receiver`, `telephony_medium`, `start_time`, `end_time`, `creation`, `recording_url`, and
	`recording_url_path`, where the browser plays the recording), and:
	- `contact`: the other party's `full_name` and `image`, or null for an unknown number.
	- `reference`: the lead or deal the call belongs to, as `doctype`, `name`, `title` and
	  `status`, or null. Null too when the user cannot read it.
	- `notes` and `tasks`: the call's first 50 notes (`name`, `title`, `content` as text cut to
	  300 characters) and tasks (`name`, `title`, `status`, `priority`, `due_date`), with
	  `note_count` and `task_count`, the totals.
	"""
	if not frappe.has_permission("CRM Call Log", "read", name):
		frappe.throw(_("Not permitted"), frappe.PermissionError)

	doc = frappe.get_doc("CRM Call Log", name)
	call = {field: doc.get(field) for field in CALL_LOG_FIELDS}
	if doc.recording_url:
		call["recording_url_path"] = get_recording_url_path(doc.name, doc.recording_url)
	call["contact"] = get_contact_summary(doc)
	call["reference"] = get_reference_summary(doc.get_crm_references())
	call.update(get_linked_records(doc))
	return call


def get_linked_records_set(call) -> set[tuple[str, str]]:
	"""The (doctype, name) of each note and task the call links to, or none for no call."""
	if not call:
		return set()
	linked = {
		(link.link_doctype, str(link.link_name))
		for link in call.links
		if link.link_doctype in ("FCRM Note", "CRM Task")
	}
	if call.note:
		linked.add(("FCRM Note", call.note))
	return linked


def get_reference_summary(references: dict[str, str]) -> dict | None:
	"""The call's lead, else its deal, with its title and status; None when the user cannot read it."""
	for doctype in CRM_REFERENCES:
		name = references.get(doctype)
		if name and frappe.has_permission(doctype, "read", name):
			return {
				"doctype": doctype,
				"name": name,
				"title": get_record_title(doctype, name),
				"status": frappe.db.get_value(doctype, name, "status"),
			}
	return None


def get_linked_records(doc) -> dict:
	"""The notes and tasks the call links to (its `note` field first), as get_call_log returns them."""
	note_names, task_names = get_linked_names(doc.note, doc.links)
	notes = get_permitted_docs("FCRM Note", note_names, ["name", "title", "content"])
	for note in notes:
		note.content = (strip_html_tags(note.content or "").strip())[:NOTE_TEXT_LENGTH]
	tasks = get_permitted_docs("CRM Task", task_names, ["name", "title", "status", "priority", "due_date"])
	return {"notes": notes, "note_count": len(note_names), "tasks": tasks, "task_count": len(task_names)}


def get_linked_names(note: str | None, links) -> tuple[list[str], list[str]]:
	"""The call's note names (its `note` field first) and task names, from its links."""
	note_names = [note] if note else []
	task_names = []
	for link in links:
		if link.link_doctype == "CRM Task":
			task_names.append(link.link_name)
		elif link.link_doctype == "FCRM Note" and link.link_name not in note_names:
			note_names.append(link.link_name)
	return note_names, task_names


def get_permitted_docs(doctype: str, names: list[str], fields: list[str]) -> list[dict]:
	"""The first LINKED_LIMIT of `names` the user can read, in their order."""
	names = names[:LINKED_LIMIT]
	if not names or not frappe.has_permission(doctype, "read"):
		return []

	docs = frappe.get_list(doctype, filters={"name": ("in", names)}, fields=fields, limit=len(names))
	return sorted(docs, key=lambda doc: names.index(str(doc.name)))


@frappe.whitelist(methods=["POST"])
def create_lead_from_call_log(call_log: str, lead_details: dict | None = None) -> str:
	"""Create a lead from a call log and link the call to it.

	call_log: the CRM Call Log's name.
	lead_details: CRM Lead fields to set, such as `first_name`; other keys are ignored. The lead
	  owner defaults to the user, the mobile number to the call's `from` number.

	Returns the new lead's name.
	"""
	if not call_log:
		frappe.throw(_("A valid call log is required."), frappe.ValidationError)
	call_doc = frappe.get_doc("CRM Call Log", call_log)

	if not call_doc.has_permission("write"):
		frappe.throw(_("You are not permitted to update this call log."), frappe.PermissionError)

	if not frappe.has_permission("CRM Lead", "create"):
		frappe.throw(_("You are not permitted to create leads."), frappe.PermissionError)

	lead = frappe.new_doc("CRM Lead")
	valid_fieldnames = [df.fieldname for df in frappe.get_meta("CRM Lead").fields]
	details = {key: value for key, value in (lead_details or {}).items() if key in valid_fieldnames}
	details["lead_owner"] = details.get("lead_owner") or frappe.session.user
	details["mobile_no"] = details.get("mobile_no") or call_doc.get("from") or ""
	if not details.get("first_name"):
		details["first_name"] = _("Lead from call {0}").format(details["mobile_no"] or call_doc.name)

	lead.update(details)
	lead.insert()

	call_doc.link_with_reference_doc("CRM Lead", lead.name)
	call_doc.save()

	return lead.name
