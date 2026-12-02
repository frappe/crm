import frappe
from frappe import _
from frappe.email.doctype.email_template.email_template import get_email_template
from frappe.utils import get_datetime, now_datetime, strip_html_tags

from crm.utils import sales_user_only

MAX_TEMPLATES = 5
PREVIEW_CHARS = 200


@frappe.whitelist()
def cancel_scheduled_email(name: str):
	"""Delete a scheduled email before it goes out and return it as a draft to edit."""
	communication, queues = get_scheduled_email(name)

	file_urls = frappe.get_all(
		"File",
		filters={"attached_to_doctype": "Communication", "attached_to_name": name},
		pluck="file_url",
	)
	attachments = (
		frappe.get_all(
			"File",
			filters={
				"attached_to_doctype": communication.reference_doctype,
				"attached_to_name": communication.reference_name,
				"file_url": ["in", file_urls],
			},
			fields=["name", "file_name", "file_url"],
		)
		if file_urls
		else []
	)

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


@frappe.whitelist()
def send_scheduled_email_now(name: str):
	"""Send a scheduled email right away instead of at its scheduled time."""
	communication, queues = get_scheduled_email(name)

	communication.db_set(
		{"send_after": None, "delivery_status": "Sending", "communication_date": now_datetime()}
	)
	for queue in queues:
		frappe.db.set_value("Email Queue", queue, "send_after", None)
		# Same as sending with `now`; if it can't go out here, the queue retries it
		frappe.get_doc("Email Queue", queue).send()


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


@frappe.whitelist()
@frappe.read_only()
@sales_user_only
def find_templates(doctype: str, keywords: list[str]) -> list[dict]:
	"""Enabled email templates for `doctype`, or for no doctype, whose name, subject or body has one
	of `keywords`. Returns up to 5, best match first, each with a plain-text `preview` of its body."""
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


@frappe.whitelist()
@frappe.read_only()
@sales_user_only
def render_template(template: str, doctype: str, name: str) -> dict:
	"""Fill an email template from a record as the composer does, so `{{ field }}` and
	`{{ doc.field }}` both work."""
	doc = frappe.get_doc(doctype, name)
	doc.check_permission("read")
	fields = doc.as_dict()
	return get_email_template(template, {**fields, "doc": fields})
