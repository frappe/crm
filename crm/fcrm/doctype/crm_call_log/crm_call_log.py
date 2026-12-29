# Copyright (c) 2023, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe import _, generate_hash
from frappe.model.document import Document
from frappe.utils import get_datetime, strip_html_tags

from crm.api import activity
from crm.api import lead as lead_api
from crm.api.activity.interactions import get_routed_record, record
from crm.api.deprecation import moved_to
from crm.api.inbox.unmatched.hooks import on_call as on_unmatched_call
from crm.api.inbox.writers import MISSED_CALL_STATUSES, Message, add_inbound, clear
from crm.fcrm.doctype.crm_notification.crm_notification import get_record_title
from crm.integrations.phone_lookup import find_contact_by_phone_number
from crm.utils import normalize_phone, seconds_to_duration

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
		"""A phone integration always knows both numbers; a call logged by hand may not."""
		if self.telephony_medium and self.telephony_medium != "Manual" and not (self.get("from") and self.to):
			frappe.throw(_("A {0} call log needs a From and a To number.").format(self.telephony_medium))
		self.validate_linked_records()

	def validate_linked_records(self):
		"""Those who can read the call also read its notes and tasks, so a user links only notes and tasks they can read.
		A call changes its lead's or deal's activity and inbox, so a user links only those they can edit."""
		if self.flags.ignore_permissions:
			return
		before = self.get_doc_before_save()
		for doctype, name in get_crm_records_set(self) - get_crm_records_set(before):
			if not frappe.has_permission(doctype, "write", name):
				frappe.throw(
					_("You cannot link {0} {1}, which you cannot edit.").format(_(doctype), name),
					frappe.PermissionError,
				)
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
		self.update_inbox()

	def update_inbox(self):
		"""A missed incoming call asks for a call back; an answered one clears the record's items."""
		if self.type != "Incoming":
			return
		on_unmatched_call(self)
		references = set(self.get_crm_references().items())
		before = self.get_doc_before_save()
		# telephony integrations link the record in a later save than the one that sets the status
		if before and before.status == self.status:
			references -= set(before.get_crm_references().items())
		at = self.start_time or self.creation
		records = {get_routed_record(doctype, docname) for doctype, docname in references}
		for doctype, docname in records:
			if self.status in MISSED_CALL_STATUSES:
				add_inbound(doctype, docname, self.get_inbox_message(doctype, docname, at))
			elif self.status == "Completed":
				clear(doctype, docname, self.end_time or at)

	def get_inbox_message(self, doctype: str, docname: str, at) -> Message:
		"""A missed call on the record: the caller is its lead, or the deal contact with the number."""
		person = get_reference_contact(doctype, docname, self.get("from")) or {}
		sender = (self.get("from"), person.get("full_name") or None)
		return Message("Call", self.doctype, self.name, get_datetime(at), None, *sender)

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
	return f"/api/method/crm.api.integrations.ui.get_recording_url?call_log_name={name}"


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
			"contact": contact.get("contact"),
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
			"contact": contact.get("contact"),
		}

	return call


def get_call_contact(call, phone_number):
	"""The lead or deal the call points to, or the best match for the number when it
	points to neither. Two records can share a number, so once the call points to a
	record the number only picks among that record's own people."""
	doctype, name = call.get("reference_doctype"), call.get("reference_docname")
	if doctype not in ("CRM Lead", "CRM Deal") or not name:
		return find_contact_by_phone_number(phone_number, readable_only=True)

	if not frappe.has_permission(doctype, "read", name):
		return {}

	return get_reference_contact(doctype, name, phone_number) or {}


def get_reference_contact(doctype, name, phone_number=None):
	"""Who a call on this lead or deal was with, as {full_name, image}, plus `contact` (its ID)
	for a deal's contact. On a deal with contacts, the contact with the call's number, else no
	one, so the call shows the number and not another contact's name; with no number (a call
	logged by hand), the primary contact."""
	if doctype == "CRM Lead":
		lead = frappe.db.get_value("CRM Lead", name, ["lead_name", "image"], as_dict=True)
		return lead and {"full_name": lead.lead_name, "image": lead.image}

	contacts = get_deal_contact_numbers(name)
	if contacts:
		match = get_contact_with_number(contacts, phone_number) if phone_number else contacts[0]
		return match and {key: match[key] for key in ("contact", "full_name", "image")}

	deal = frappe.db.get_value(
		"CRM Deal", name, ["lead_name", "organization", "organization_name"], as_dict=True
	)
	deal_name = deal and (deal.lead_name or deal.organization or deal.organization_name)
	return deal_name and {"full_name": deal_name}


def get_contact_with_number(contacts: list[dict], phone_number: str) -> dict | None:
	"""The first of `contacts` with the number; none for a withheld one ("anonymous") that has no digits."""
	target = normalize_phone(phone_number)
	return next((contact for contact in contacts if target and target in contact["numbers"]), None)


def get_deal_contact_numbers(deal: str) -> list[dict]:
	"""The deal's contacts, the primary first, each {contact, full_name, image, numbers}: the set
	of its mobile and listed phones, normalized."""
	names = frappe.get_all(
		"CRM Contacts",
		filters={"parenttype": "CRM Deal", "parent": deal},
		pluck="contact",
		order_by="is_primary desc, idx asc",
	)
	if not names:
		return []
	rows = frappe.get_all(
		"Contact",
		filters={"name": ("in", names)},
		fields=["name", "full_name", "image", "mobile_no", "phone"],
	)
	phones = frappe.get_all(
		"Contact Phone",
		filters={"parenttype": "Contact", "parent": ("in", names)},
		fields=["parent", "phone"],
	)
	by_name = {
		row.name: {
			"contact": row.name,
			"full_name": row.full_name,
			"image": row.image,
			"numbers": {normalize_phone(row.mobile_no), normalize_phone(row.phone)},
		}
		for row in rows
	}
	for phone in phones:
		by_name[phone.parent]["numbers"].add(normalize_phone(phone.phone))
	for contact in by_name.values():
		contact["numbers"].discard("")
	return [by_name[name] for name in names if name in by_name]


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


# released frontends read it with POST
@frappe.whitelist(methods=["GET", "POST"])
@moved_to(activity.get_call_log)
def get_call_log(name: str):
	return activity.get_call_log(name)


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


def get_linked_records_set(call) -> set[tuple[str, str]]:
	"""The (doctype, name) of each note and task the call links to, or none for no call."""
	if not call:
		return set()
	note_names, task_names = get_linked_names(call.note, call.links)
	return {("FCRM Note", name) for name in note_names} | {("CRM Task", str(name)) for name in task_names}


def get_crm_records_set(call) -> set[tuple[str, str]]:
	"""The (doctype, name) of every lead and deal the call refers to, or none for no call."""
	if not call:
		return set()
	references = [(call.reference_doctype, call.reference_docname)]
	references += [(link.link_doctype, link.link_name) for link in call.links]
	return {(doctype, name) for doctype, name in references if doctype in CRM_REFERENCES and name}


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
@moved_to(lead_api.create_lead_from_call_log)
def create_lead_from_call_log(call_log: str | dict, lead_details: str | dict | None = None):
	# released callers send the name, a call log dict, or either as JSON text
	if isinstance(call_log, str) and call_log.lstrip().startswith(("{", '"')):
		call_log = frappe.parse_json(call_log)
	if isinstance(call_log, dict):
		call_log = call_log.get("name")
	if not call_log:
		frappe.throw(_("A valid call log is required."), frappe.ValidationError)
	lead_details = frappe.parse_json(lead_details or {})
	if lead_details and not isinstance(lead_details, dict):
		frappe.throw(_("Invalid lead details supplied."), frappe.ValidationError)
	return lead_api.create_lead_from_call_log(call_log, lead_details)
