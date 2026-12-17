import frappe
from frappe import _
from frappe.utils import get_datetime, now_datetime

MAX_FORWARD_ATTACHMENTS = 50


def stamp_send_time(doc, method=None):
	"""Date a scheduled email by when it went out, not when it was written."""
	if doc.delivery_status != "Sent" or not doc.send_after:
		return
	# Already stamped: the send happens after send_after, so the date has moved past it
	if get_datetime(doc.communication_date) >= get_datetime(doc.send_after):
		return
	frappe.db.set_value(
		"Communication", doc.name, "communication_date", now_datetime(), update_modified=False
	)


def get_scheduled_email(name: str):
	"""Return the Communication and its queued emails, if it's still waiting to be sent."""
	communication = frappe.get_doc("Communication", name)

	if communication.owner != frappe.session.user:
		frappe.throw(_("You can only change emails you scheduled"), frappe.PermissionError)

	if communication.delivery_status != "Scheduled":
		frappe.throw(_("This email is no longer scheduled"))

	# Lock the queue rows so the scheduler can't pick them up while we change them
	EmailQueue = frappe.qb.DocType("Email Queue")
	queues = (
		frappe.qb.from_(EmailQueue)
		.select(EmailQueue.name, EmailQueue.status)
		.where(EmailQueue.communication == name)
		.for_update()
		.run(as_dict=True)
	)
	if any(q.status != "Not Sent" for q in queues):
		frappe.throw(_("This email is already being sent"))

	return communication, [q.name for q in queues]


def get_scheduled_email_attachments(communication) -> list[dict]:
	"""The record's Files that a scheduled email attaches: name, file_name and file_url."""
	file_urls = frappe.get_all(
		"File",
		filters={"attached_to_doctype": "Communication", "attached_to_name": communication.name},
		pluck="file_url",
	)
	if not file_urls:
		return []
	return frappe.get_all(
		"File",
		filters={
			"attached_to_doctype": communication.reference_doctype,
			"attached_to_name": communication.reference_name,
			"file_url": ["in", file_urls],
		},
		fields=["name", "file_name", "file_url"],
	)


def copy_attachments_for_forward(name: str) -> dict:
	"""Copy the Files an email carries for the user; the copies share the bytes.

	The copies are not attached to anything: the record's own Files and its timeline stay as they
	were, and the user owns them, so the writer can delete one taken off the draft. A private file
	the user may not open is left out, by Frappe's rule for a File that points at existing bytes.
	"""
	email = frappe.db.get_value("Communication", name, ["reference_doctype", "reference_name"], as_dict=True)
	if not email:
		frappe.throw(_("Email {0} not found").format(name), frappe.DoesNotExistError)
	if not email.reference_doctype or not email.reference_name:
		frappe.throw(_("This email is not linked to a record"))
	# whoever sees the record's timeline sees its emails; the forward goes out from the record
	frappe.has_permission(email.reference_doctype, "read", email.reference_name, throw=True)
	frappe.has_permission(email.reference_doctype, "email", email.reference_name, throw=True)

	# each copy passes Frappe's private-file check, so this list needs no permission query
	files = frappe.get_all(
		"File",
		filters={"attached_to_doctype": "Communication", "attached_to_name": name, "is_folder": 0},
		pluck="name",
		order_by="creation asc",
	)
	copies, left_out = [], []
	for index, file_name in enumerate(files):
		original = frappe.get_doc("File", file_name)
		copy = copy_file(original) if index < MAX_FORWARD_ATTACHMENTS else None
		if copy:
			copies.append(copy)
		else:
			left_out.append(original.file_name)
	return {"attachments": copies, "left_out": left_out}


def copy_file(original) -> dict | None:
	"""A new File on the same bytes, owned by the user; None if they are gone or the user may not open them."""
	copy = frappe.copy_doc(original)
	copy.update({"attached_to_doctype": None, "attached_to_name": None, "attached_to_field": None})
	copy.folder = None
	# as File.create_attachment_copy: the bytes are not read or hashed again
	copy.flags.copy_from_existing_file = True
	try:
		copy.insert(ignore_permissions=True)
	# Frappe raises IOError for bytes no longer on disk
	except (frappe.PermissionError, OSError):
		frappe.clear_last_message()
		return None
	return {
		"name": copy.name,
		"file_name": copy.file_name,
		"file_url": copy.file_url,
		"file_type": copy.file_type,
	}


def get_unsubscribed(emails: list[str], doctype: str, name: str | int) -> list[str]:
	"""The addresses in `emails` that unsubscribed from all emails or from this record's."""
	EmailUnsubscribe = frappe.qb.DocType("Email Unsubscribe")
	return (
		frappe.qb.from_(EmailUnsubscribe)
		.select(EmailUnsubscribe.email)
		.distinct()
		.where(EmailUnsubscribe.email.isin(emails))
		.where(
			(EmailUnsubscribe.global_unsubscribe == 1)
			| ((EmailUnsubscribe.reference_doctype == doctype) & (EmailUnsubscribe.reference_name == name))
		)
		.run(pluck=True)
	)
