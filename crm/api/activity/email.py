import frappe
from frappe import _
from frappe.utils import get_datetime, now_datetime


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
