# Copyright (c) 2023, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe import _, generate_hash
from frappe.model.document import Document

from crm.api.interactions import record
from crm.integrations.api import get_contact_by_phone_number
from crm.utils import seconds_to_duration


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

	@staticmethod
	def default_list_data():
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
				"width": "9rem",
			},
			{
				"label": "Status",
				"type": "Select",
				"key": "status",
				"width": "9rem",
			},
			{
				"label": "Duration",
				"type": "Duration",
				"key": "duration",
				"width": "6rem",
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
				"width": "8rem",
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
			"creation",
		]
		return {"columns": columns, "rows": rows}

	def parse_list_data(calls):
		return [parse_call_log(call) for call in calls] if calls else []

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
		recording_url = d.get("recording_url")
		if not recording_url:
			return d

		# a recording uploaded to this site is played straight from its file path,
		# the proxy only fetches recordings hosted somewhere else
		if recording_url.startswith(("/files/", "/private/files/")):
			d["recording_url_path"] = recording_url
		else:
			d["recording_url_path"] = (
				f"/api/method/crm.integrations.api.get_recording_url?call_log_name={d.get('name')}"
			)
		return d


def parse_call_log(call):
	call["show_recording"] = False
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


@frappe.whitelist()
def get_call_log(name: str):
	if not frappe.has_permission("CRM Call Log", "read", name):
		frappe.throw(_("Not permitted"), frappe.PermissionError)

	doc = frappe.get_cached_doc(
		"CRM Call Log",
		name,
		fields=[
			"name",
			"caller",
			"receiver",
			"duration",
			"type",
			"status",
			"from",
			"to",
			"note",
			"recording_url",
			"recording_url_path",
			"reference_doctype",
			"reference_docname",
			"creation",
		],
	)
	call = parse_call_log(doc.as_dict())

	note_names = [call["note"]] if call.get("note") else []
	task_names = []
	for link in call.get("links") or []:
		link_doctype, link_name = link.get("link_doctype"), link.get("link_name")
		if link_doctype == "CRM Task":
			task_names.append(link_name)
		elif link_doctype == "FCRM Note":
			note_names.append(link_name)

	references = doc.get_crm_references()

	call["_notes"] = get_permitted_docs("FCRM Note", note_names)
	call["_tasks"] = get_permitted_docs("CRM Task", task_names)

	lead, deal = references.get("CRM Lead"), references.get("CRM Deal")
	if lead and frappe.has_permission("CRM Lead", "read", lead):
		call["_lead"] = lead
	if deal and frappe.has_permission("CRM Deal", "read", deal):
		call["_deal"] = deal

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


<<<<<<< HEAD
def get_permitted_docs(doctype: str, names: list[str]) -> list[dict]:
=======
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
>>>>>>> 3756ee4 (fix(calls): link a call only to leads and deals the user can edit)
	if not names or not frappe.has_permission(doctype, "read"):
		return []

	docs = frappe.get_list(doctype, filters={"name": ("in", names)}, fields=["*"], limit=len(names))
	return sorted(docs, key=lambda doc: names.index(str(doc.name)))


@frappe.whitelist()
def create_lead_from_call_log(call_log: str | dict, lead_details: str | dict | None = None):
	call_log_data = frappe.parse_json(call_log or {})

	if isinstance(call_log_data, str):
		call_log_name = call_log_data
	elif isinstance(call_log_data, dict):
		call_log_name = call_log_data.get("name")
	else:
		call_log_name = None

	if not call_log_name:
		frappe.throw(_("A valid call log is required."), frappe.ValidationError)

	call_doc = frappe.get_doc("CRM Call Log", call_log_name)

	if not call_doc.has_permission("write"):
		frappe.throw(_("You are not permitted to update this call log."), frappe.PermissionError)

	if not frappe.has_permission("CRM Lead", "create"):
		frappe.throw(_("You are not permitted to create leads."), frappe.PermissionError)

	lead_details_data = frappe.parse_json(lead_details or {})
	if lead_details_data and not isinstance(lead_details_data, dict):
		frappe.throw(_("Invalid lead details supplied."), frappe.ValidationError)

	lead = frappe.new_doc("CRM Lead")
	meta = frappe.get_meta("CRM Lead")
	valid_fieldnames = [df.fieldname for df in meta.fields]

	sanitized_details = {
		key: value for key, value in (lead_details_data or {}).items() if key in valid_fieldnames
	}

	if "lead_owner" in valid_fieldnames and not sanitized_details.get("lead_owner"):
		sanitized_details["lead_owner"] = frappe.session.user

	if "mobile_no" in valid_fieldnames and not sanitized_details.get("mobile_no"):
		sanitized_details["mobile_no"] = call_doc.get("from") or ""

	if "first_name" in valid_fieldnames and not sanitized_details.get("first_name"):
		reference_label = sanitized_details.get("mobile_no") or call_doc.name
		sanitized_details["first_name"] = _("Lead from call {0}").format(reference_label)

	lead.update(sanitized_details)
	lead.insert()

	call_doc.link_with_reference_doc("CRM Lead", lead.name)
	call_doc.save()

	return lead.name
