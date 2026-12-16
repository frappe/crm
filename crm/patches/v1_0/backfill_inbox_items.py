import frappe
from frappe.utils import add_days, create_batch, get_datetime, now_datetime

from crm.api.inbox.writers import RECORD_DOCTYPES, REOPENED, Message, get_holders, get_item_name, insert_item

BACKFILL_DAYS = 14
BATCH_SIZE = 500


def execute():
	"""Open Inbox items for leads and deals still awaiting a reply from the last 14 days."""
	since = add_days(now_datetime(), -BACKFILL_DAYS)
	created = 0
	for doctype in RECORD_DOCTYPES:
		filters = {"awaiting_reply_since": (">=", since)}
		if doctype == "CRM Lead":
			filters["converted"] = 0
		names = frappe.get_all(doctype, filters=filters, pluck="name")
		for batch in create_batch(names, BATCH_SIZE):
			for name, message in get_latest_inbound(doctype, batch, since).items():
				created += backfill_record(doctype, name, message)
	print(f"Inbox items backfilled: {created}")


def backfill_record(doctype: str, name: str, message: Message) -> int:
	created = 0
	for user in get_holders(doctype, name):
		if not get_item_name(doctype, name, user):
			insert_item(doctype, name, user, {**REOPENED, **message.as_fields()})
			created += 1
	return created


def get_latest_inbound(doctype: str, names: list[str], since) -> dict[str, Message]:
	"""Each record's latest received email or incoming WhatsApp message since `since`.

	A record awaits a reply since its latest inbound message, so older messages do not matter.
	"""
	latest = {}
	for reference, message in get_inbound_messages(doctype, names, since):
		if reference not in latest or message.at > latest[reference].at:
			latest[reference] = message
	return latest


def get_inbound_messages(doctype: str, names: list[str], since):
	emails = frappe.get_all(
		"Communication",
		filters={
			"reference_doctype": doctype,
			"reference_name": ("in", names),
			"communication_type": "Communication",
			"sent_or_received": "Received",
			"communication_date": (">=", since),
		},
		fields=["name", "reference_name", "subject", "communication_date"],
	)
	for email in emails:
		at = get_datetime(email.communication_date)
		yield email.reference_name, Message("Email", "Communication", email.name, at, email.subject)

	if not frappe.db.table_exists("WA Message"):
		return
	messages = frappe.get_all(
		"WA Message",
		filters={
			"reference_doctype": doctype,
			"reference_docname": ("in", names),
			"direction": "Incoming",
			"creation": (">=", since),
		},
		fields=["name", "reference_docname", "message", "creation"],
	)
	for row in messages:
		at = get_datetime(row.creation)
		yield row.reference_docname, Message("WhatsApp", "WA Message", row.name, at, row.message)
