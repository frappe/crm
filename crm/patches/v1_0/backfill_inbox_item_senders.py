from collections import defaultdict

import frappe
from frappe.utils import create_batch

from crm.api.inbox.writers import ITEM
from crm.api.whatsapp import get_whatsapp_sender
from crm.fcrm.doctype.crm_call_log.crm_call_log import get_reference_contact
from crm.utils import get_email_sender

BATCH_SIZE = 500


def execute():
	"""Fill each Inbox item's sender and sender name from its latest message."""
	items = frappe.get_all(
		ITEM,
		filters={"sender": ("is", "not set"), "last_source_name": ("is", "set")},
		fields=["name", "reference_doctype", "reference_name", "last_source_doctype", "last_source_name"],
	)
	by_source = defaultdict(list)
	for item in items:
		by_source[item.last_source_doctype].append(item)

	filled = 0
	for doctype, rows in by_source.items():
		get_senders = SENDERS.get(doctype)
		if not get_senders or not frappe.db.table_exists(doctype):
			continue
		for batch in create_batch(rows, BATCH_SIZE):
			for name, (sender, sender_name) in get_senders(batch).items():
				values = {"sender": sender, "sender_name": sender_name}
				frappe.db.set_value(ITEM, name, values, update_modified=False)
				filled += 1
	print(f"Inbox item senders filled: {filled}")


def get_sources(doctype: str, items: list, fields: list[str]) -> dict:
	names = [item.last_source_name for item in items]
	rows = frappe.get_all(doctype, filters={"name": ("in", names)}, fields=["name", *fields])
	return {row.name: row for row in rows}


def get_email_senders(items: list) -> dict[str, tuple]:
	emails = get_sources("Communication", items, ["sender", "sender_full_name"])
	return {
		item.name: get_email_sender(email.sender, email.sender_full_name)
		for item in items
		if (email := emails.get(item.last_source_name))
	}


def get_whatsapp_senders(items: list) -> dict[str, tuple]:
	messages = get_sources("WA Message", items, ["to"])
	return {
		item.name: get_whatsapp_sender(message.to)
		for item in items
		if (message := messages.get(item.last_source_name))
	}


def get_call_senders(items: list) -> dict[str, tuple]:
	calls = get_sources("CRM Call Log", items, ["from"])
	senders = {}
	for item in items:
		if call := calls.get(item.last_source_name):
			person = get_reference_contact(item.reference_doctype, item.reference_name, call["from"]) or {}
			senders[item.name] = (call["from"], person.get("full_name") or None)
	return senders


SENDERS = {
	"Communication": get_email_senders,
	"WA Message": get_whatsapp_senders,
	"CRM Call Log": get_call_senders,
}
