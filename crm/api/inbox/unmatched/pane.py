import frappe
from frappe.desk.form.activity import build_email_activities

from crm.api.inbox.unmatched.link import get_own_rows
from crm.api.inbox.unmatched.sources import UnlinkedMessages

MAX_MESSAGES = 50
EMAIL_FIELDS = (
	"name",
	"creation",
	"communication_date",
	"sender",
	"sender_full_name",
	"recipients",
	"cc",
	"bcc",
	"subject",
	"content",
	"delivery_status",
)
WHATSAPP_FIELDS = (
	"name",
	"direction",
	"from",
	"to",
	"creation",
	"message",
	"mime_type",
	"media_url",
	"status",
	"message_id",
	"context_message_id",
	"reply_to_message",
)


def get_sender_messages(name: str, channel: str) -> list[dict]:
	"""The row's sender's unlinked messages on one channel that the user can see, newest first."""
	row = get_own_rows([name])[0]
	messages = UnlinkedMessages(row.sender, user=frappe.session.user)
	if channel == "Email":
		return get_email_rows(messages)
	if channel == "WhatsApp":
		return messages.get_whatsapp_rows(fields=WHATSAPP_FIELDS, limit=MAX_MESSAGES)
	return get_call_rows(messages)


def get_email_rows(messages: UnlinkedMessages) -> list[dict]:
	"""Rows as the record timeline's email rows, attachments included."""
	emails = messages.get_emails(fields=EMAIL_FIELDS, limit=MAX_MESSAGES)
	files = frappe.get_all(
		"File",
		filters={
			"attached_to_doctype": "Communication",
			"attached_to_name": ("in", [e.name for e in emails] or [""]),
		},
		fields=["attached_to_name", "file_url", "file_name", "file_size", "is_private"],
	)
	for email in emails:
		email.attachments = [file for file in files if file.attached_to_name == email.name]
	user_info: dict = {}
	frappe.utils.add_user_info({email.sender for email in emails}, user_info)
	return build_email_activities(emails, user_info)


def get_call_rows(messages: UnlinkedMessages) -> list[dict]:
	"""Rows as the record timeline's call rows."""
	# circular: the call log imports crm.api, which imports crm.api.inbox
	from crm.api.record.additional_activities import CALL_FIELDS, get_rows
	from crm.fcrm.doctype.crm_call_log.crm_call_log import get_list_links, get_summary_shape, parse_call_log

	names = [call.name for call in messages.get_calls(fields=("name",), limit=MAX_MESSAGES)]
	if not names:
		return []
	calls = frappe.get_all(
		"CRM Call Log",
		filters={"name": ("in", names)},
		fields=["name", "owner", "creation", "modified", *CALL_FIELDS],
		order_by="creation desc",
	)
	links = get_list_links(names)
	for call in calls:
		call.update(get_summary_shape(call, links.get(call.name, [])))
	return get_rows("call", [parse_call_log(call) for call in calls])
