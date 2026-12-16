from typing import Literal

import frappe
from frappe import _
from frappe.desk.form.utils import add_comment as frappe_add_comment
from frappe.email.doctype.email_template.email_template import get_email_template
from frappe.utils import cint, get_fullname, now_datetime, strip_html_tags

from crm.api.activity import calls, comment, email, event
from crm.api.generic_pages import check_doctype_opens
from crm.utils import sales_user_only

MAX_UNSUBSCRIBED_CHECK = 200
MAX_TEMPLATES = 5
PREVIEW_CHARS = 200
EventDocType = Literal["Event", "Event Participants", "Event Notifications"]


@frappe.whitelist(methods=["POST"])
def add_comment(
	reference_doctype: str,
	reference_name: str | int,
	content: str,
	attachments: list[str | dict] | None = None,
) -> dict:
	"""Add a comment to a record as the current user; return the Comment.

	Needs read access to the record. @mentions in the content notify those users.
	reference_doctype: the record's DocType.
	reference_name: the record's name.
	content: the comment as HTML.
	attachments: File names to attach to the comment, or {fname, fcontent} dicts.
	"""
	doc = frappe_add_comment(
		reference_doctype,
		reference_name,
		content,
		comment_email=frappe.session.user,
		comment_by=get_fullname(frappe.session.user),
	)
	if attachments and doc.name:
		comment.add_attachments(doc.name, attachments)
	return doc.as_dict(no_nulls=True)


@frappe.whitelist(methods=["POST"])
def cancel_scheduled_email(name: str) -> dict:
	"""Delete a scheduled email before it goes out; return it as a draft to edit.

	Only the user who scheduled it can, while it is still waiting. Returns subject, content,
	sender, recipients, cc, bcc, in_reply_to and attachments (name, file_name, file_url).
	name: the email's Communication.
	"""
	communication, queues = email.get_scheduled_email(name)
	attachments = email.get_scheduled_email_attachments(communication)

	for queue in queues:
		frappe.delete_doc("Email Queue", queue, ignore_permissions=True, ignore_on_trash=True)
	communication.delete(ignore_permissions=True)

	return {
		"subject": communication.subject,
		"content": communication.content,
		"sender": communication.sender,
		"recipients": communication.recipients,
		"cc": communication.cc,
		"bcc": communication.bcc,
		"in_reply_to": communication.in_reply_to,
		"attachments": attachments,
	}


@frappe.whitelist(methods=["POST"])
def send_scheduled_email_now(name: str) -> None:
	"""Send a scheduled email now instead of at its scheduled time.

	Only the user who scheduled it can, while it is still waiting.
	name: the email's Communication.
	"""
	communication, queues = email.get_scheduled_email(name)

	communication.db_set(
		{"send_after": None, "delivery_status": "Sending", "communication_date": now_datetime()}
	)
	for queue in queues:
		frappe.db.set_value("Email Queue", queue, "send_after", None)
		# Same as sending with `now`; if it can't go out here, the queue retries it
		frappe.get_doc("Email Queue", queue).send()


@frappe.whitelist(methods=["POST"])
def copy_email_attachments(name: str) -> dict:
	"""Copy an email's attachments for a forward of it to attach.

	The forward owns the copies: taking one off the draft deletes the copy, never the email's
	own File. The copies belong to the user and to no record, so the record's attachments stay
	as they were. Needs read and email access to the email's record, as its timeline and sending do.
	Returns attachments (each copy's name, file_name, file_url and file_type, at most 50) and
	left_out (the file names not copied: private files the user may not open, files whose bytes
	are gone, and any past 50).
	name: the email's Communication.
	"""
	return email.copy_attachments_for_forward(name)


@frappe.whitelist(methods=["GET", "POST"])
@frappe.read_only()
@sales_user_only
def get_unsubscribed_emails(emails: list[str], doctype: str, name: str | int) -> list[str]:
	"""Return the given addresses that opted out of a record's emails.

	Mirrors the filter in frappe's QueueBuilder, which drops these recipients without an error.
	The answer holds only addresses from `emails`, so it is never longer than the input.
	Needs a Sales role and read access to the record, whose DocType must open in CRM.
	A read, it also takes POST, because a list of addresses does not fit a query string.
	emails: the email's To, Cc and Bcc addresses, at most 200.
	doctype: the record's DocType.
	name: the record's name.
	"""
	check_doctype_opens(doctype)
	frappe.has_permission(doctype, "read", name, throw=True)
	if not emails:
		return []
	if len(emails) > MAX_UNSUBSCRIBED_CHECK:
		frappe.throw(
			_("Check at most {0} addresses at a time").format(MAX_UNSUBSCRIBED_CHECK),
			frappe.ValidationError,
		)
	return email.get_unsubscribed(emails, doctype, name)


@frappe.whitelist(methods=["GET", "POST"])
@frappe.read_only()
@sales_user_only
def find_email_templates(doctype: str, keywords: list[str]) -> list[dict]:
	"""Find enabled email templates for a doctype by keywords, best match first.

	Searches the name, subject and body of templates for the doctype or for no doctype.
	Returns up to 5, each with name, subject and preview, the body as plain text cut to 200
	characters. A read, it also takes POST, as a list does not fit a query string.
	doctype: the DocType the email is for, such as CRM Lead or CRM Deal.
	keywords: words to look for; a match in the name or subject counts more.
	"""
	words = [word.strip().lower() for word in keywords if word and word.strip()]
	templates = frappe.get_list(
		"Email Template",
		filters={"enabled": 1},
		or_filters=[["reference_doctype", "=", doctype], ["reference_doctype", "is", "not set"]],
		fields=["name", "subject", "response", "response_html", "use_html"],
	)
	ranked = []
	for template in templates:
		title = f"{template.name} {template.subject or ''}".lower()
		text = (template.response_html if template.use_html else template.response) or ""
		body = " ".join(strip_html_tags(text).split())
		score = sum(3 * (word in title) + (word in body.lower()) for word in words)
		if score:
			ranked.append((score, template.name, template.subject, body))
	ranked.sort(key=lambda row: -row[0])
	return [
		{"name": name, "subject": subject, "preview": body[:PREVIEW_CHARS]}
		for _score, name, subject, body in ranked[:MAX_TEMPLATES]
	]


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
@sales_user_only
def render_email_template(template: str, doctype: str, name: str | int) -> dict:
	"""Fill an email template from a record; return its subject and message.

	It fills them as the composer does: both `{{ field }}` and `{{ doc.field }}` work. Needs read access to the record.
	template: the Email Template's name.
	doctype: the record's DocType.
	name: the record's name.
	"""
	doc = frappe.get_doc(doctype, name)
	doc.check_permission("read")
	fields = doc.as_dict()
	return get_email_template(template, {**fields, "doc": fields})


@frappe.whitelist(methods=["GET", "POST"])
@frappe.read_only()
def get_events(
	doctype: EventDocType = "Event",
	fields: list[str] | None = None,
	filters: dict | list | None = None,
	or_filters: dict | list | None = None,
	order_by: str | None = None,
	limit: int | None = None,
	limit_start: int = 0,
) -> list[dict]:
	"""List events, or their participants or reminders, like frappe.client.get_list.

	The user sees what Frappe's Event rules allow, plus events linked to a lead or deal the
	user can read. Filters, fields and order take plain fields only. An Event row also has
	is_booking, true when a booking made it, and booking_guest and booking_details when the
	user can read that booking. At most 2000 rows.
	A read, it also takes POST, as filters do not fit a query string.
	doctype: "Event", or "Event Participants" or "Event Notifications" for its child rows.
	fields: fields to return; default all.
	filters: as in frappe.client.get_list, such as {"reference_docname": "CRM-DEAL-0001"}.
	or_filters: as filters, but any one of them matches.
	order_by: a field and direction, such as "starts_on asc"; default newest first.
	limit: how many rows; at most and by default 2000.
	limit_start: how many rows to skip.
	"""
	if doctype not in event.EVENT_DOCTYPES:
		frappe.throw(_("Not an event list"), frappe.PermissionError)
	frappe.has_permission("Event", "read", throw=True)
	limit = min(cint(limit) or event.MAX_EVENT_ROWS, event.MAX_EVENT_ROWS)
	table = frappe.qb.DocType(doctype)
	event_of = table.name if doctype == "Event" else table.parent

	# Visibility is part of the query, so the caller's filters, order and limit only
	# ever see rows the user may read: no answer depends on a hidden row.
	query = frappe.get_all(
		doctype,
		fields=event.plain_fields(doctype, fields or ["*"]),
		filters=event.plain_filters(filters),
		or_filters=event.plain_filters(or_filters),
		order_by=event.plain_order_by(order_by) or "creation desc",
		limit_start=cint(limit_start),
		limit_page_length=limit,
		run=False,
	)
	rows = query.where(event_of.isin(event.visible_events())).run(as_dict=True)
	return event.add_booking_guests(rows) if doctype == "Event" else rows


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_event(name: str) -> dict:
	"""Return an event with its participants, under the same rule as get_events.

	Has the Event's fields, plus is_booking, and booking_guest and booking_details when the user
	can read the booking that made it.
	name: the Event's name.
	"""
	Event = frappe.qb.DocType("Event")
	if not event.visible_events().where(Event.name == name).run():
		frappe.throw(_("Not permitted"), frappe.PermissionError)
	return event.add_booking_guests([frappe.get_doc("Event", name).as_dict()])[0]


@frappe.whitelist(methods=["POST"])
def delete_event(name: str) -> None:
	"""Delete an event: its owner can, as can users Frappe lets delete it.

	Frappe lets only System Managers delete an Event; in the CRM its owner may too.
	name: the Event's name.
	"""
	doc = frappe.get_doc("Event", name)
	if frappe.has_permission("Event", "delete", doc=doc):
		doc.delete()
		return
	if doc.owner != frappe.session.user:
		frappe.throw(_("Only the event's owner can delete it"), frappe.PermissionError)
	doc.delete(ignore_permissions=True)  # its owner, checked above  # nosemgrep: frappe-ignore-permissions


@frappe.whitelist(methods=["POST"])
def pin_note(name: str, pinned: bool) -> None:
	"""Pin or unpin a note without changing when it was last edited.

	Sets pinned, pinned_by and pinned_on, and adds a Version for the lead or deal timeline.
	Needs write access to the note.
	name: the FCRM Note to pin or unpin.
	pinned: True to pin, False to unpin.
	"""
	note = frappe.get_doc("FCRM Note", name)
	note.check_permission("write")
	if bool(note.pinned) == bool(pinned):
		return

	frappe.db.set_value(
		"FCRM Note",
		name,
		{
			"pinned": int(pinned),
			"pinned_by": frappe.session.user if pinned else None,
			"pinned_on": frappe.utils.now() if pinned else None,
		},
		update_modified=False,
	)
	# keep a history entry (shown on the lead or deal timeline) without changing "last edited"
	frappe.get_doc(
		{
			"doctype": "Version",
			"ref_doctype": "FCRM Note",
			"docname": name,
			"data": frappe.as_json({"changed": [["pinned", int(note.pinned), int(pinned)]]}),
		}
	).insert(ignore_permissions=True)


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_call_log(name: str) -> dict:
	"""Return a call log with its other party, lead or deal, notes and tasks.

	Returns the call's fields (`type`, `status`, `duration` in seconds, `from`, `to`, `caller`,
	`receiver`, `telephony_medium`, `start_time`, `end_time`, `creation`, `recording_url`, and
	`recording_url_path`, where the browser plays the recording), and:
	- `contact`: the other party's `full_name` and `image`, or null for an unknown number.
	- `reference`: the lead or deal the call belongs to, as `doctype`, `name`, `title` and
	  `status`, or null. Null too when the user cannot read it.
	- `notes` and `tasks`: the call's first 50 notes (`name`, `title`, `content` as text cut to
	  300 characters) and tasks (`name`, `title`, `status`, `priority`, `due_date`), with
	  `note_count` and `task_count`, the totals.
	name: the CRM Call Log's name.
	"""
	if not frappe.has_permission("CRM Call Log", "read", name):
		frappe.throw(_("Not permitted"), frappe.PermissionError)

	doc = frappe.get_doc("CRM Call Log", name)
	call = {field: doc.get(field) for field in call_log.CALL_LOG_FIELDS}
	if doc.recording_url:
		call["recording_url_path"] = call_log.get_recording_url_path(doc.name, doc.recording_url)
	call["contact"] = call_log.get_contact_summary(doc)
	call["reference"] = call_log.get_reference_summary(doc.get_crm_references())
	call.update(call_log.get_linked_records(doc))
	return call


@frappe.whitelist(methods=["POST"])
def log_call(
	reference_doctype: Literal["CRM Lead", "CRM Deal"],
	reference_name: str,
	type: Literal["Incoming", "Outgoing"],
	duration: int,
	note: str | None = None,
	status: Literal["Completed", "No Answer", "Busy", "Failed", "Canceled"] = "Completed",
	from_number: str | None = None,
	to_number: str | None = None,
) -> dict:
	"""Log a call on a lead or deal by hand, with an optional note.

	For calls made outside CRM's phone integrations. Needs write access to the lead or deal.
	The call ends now and starts `duration` seconds before. Numbers left out come from the user and the record (`mobile_no`, else `phone`):
	on an Outgoing call `from` is the user's and `to` the record's, on an Incoming call the
	reverse. A number neither gives stays empty. Returns the call log's `name`, `type`,
	`status`, `duration`, `from`, `to`, `start_time`, `end_time`, `caller`, `receiver`,
	`note` (the FCRM Note's name, or null), `reference_doctype` and `reference_docname`.
	reference_doctype: CRM Lead or CRM Deal.
	reference_name: the lead's or deal's name.
	type: Incoming or Outgoing.
	duration: the call's length in seconds, at most a day; 0 for a call nobody answered.
	note: the note's text or HTML; makes an FCRM Note on the record, linked to the call.
	status: how the call ended.
	from_number: the caller's number, when the default does not fit.
	to_number: the number called, when the default does not fit.
	"""
	return calls.log_call(
		reference_doctype, reference_name, type, duration, note, status, from_number, to_number
	)


# imported last: the CRM Call Log module keeps a moved_to wrapper to get_call_log above
from crm.fcrm.doctype.crm_call_log import crm_call_log as call_log
