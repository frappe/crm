import frappe
from frappe.utils import add_days, get_datetime, now_datetime

from crm.api.inbox.writers import REOPENED, Message, get_holders, get_item_name, insert_item

BACKFILL_DAYS = 14


def execute():
	"""Open Inbox items for leads and deals still awaiting a reply from the last 14 days."""
	since = add_days(now_datetime(), -BACKFILL_DAYS)
	created = 0
	for doctype in ("CRM Lead", "CRM Deal"):
		filters = {"awaiting_reply_since": (">=", since)}
		if doctype == "CRM Lead":
			filters["converted"] = 0
		for name in frappe.get_all(doctype, filters=filters, pluck="name"):
			created += backfill_record(doctype, name)
	print(f"Inbox items backfilled: {created}")


def backfill_record(doctype: str, name: str) -> int:
	message = get_latest_inbound(doctype, name)
	if not message:
		return 0
	created = 0
	for user in get_holders(doctype, name):
		if not get_item_name(doctype, name, user):
			insert_item(doctype, name, user, {**REOPENED, **message.as_fields()})
			created += 1
	return created


def get_latest_inbound(doctype: str, name: str) -> Message | None:
	"""The record's latest received email or incoming WhatsApp message."""
	messages = []
	email = frappe.get_all(
		"Communication",
		filters={
			"reference_doctype": doctype,
			"reference_name": name,
			"communication_type": "Communication",
			"sent_or_received": "Received",
		},
		fields=["name", "subject", "communication_date"],
		order_by="communication_date desc",
		limit=1,
	)
	if email:
		messages.append(
			Message(
				"Email",
				"Communication",
				email[0].name,
				get_datetime(email[0].communication_date),
				email[0].subject,
			)
		)
	if frappe.db.table_exists("WA Message"):
		whatsapp = frappe.get_all(
			"WA Message",
			filters={"reference_doctype": doctype, "reference_docname": name, "direction": "Incoming"},
			fields=["name", "message", "creation"],
			order_by="creation desc",
			limit=1,
		)
		if whatsapp:
			messages.append(
				Message(
					"WhatsApp",
					"WA Message",
					whatsapp[0].name,
					get_datetime(whatsapp[0].creation),
					whatsapp[0].message,
				)
			)
	return max(messages, key=lambda message: message.at, default=None)
