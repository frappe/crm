from dataclasses import dataclass
from datetime import datetime

import frappe
from frappe.utils import get_datetime, now_datetime

from crm.api.inbox.realtime import notify
from crm.utils import is_unattended

ITEM = "CRM Inbox Item"
RECORD_DOCTYPES = ("CRM Lead", "CRM Deal")
PREVIEW_LENGTH = 140
CLEARED = {"status": "Done", "is_read": 1, "snoozed_until": None, "until_reply": 0}
REOPENED = {"status": "Open", "is_read": 0, "snoozed_until": None, "until_reply": 0}
MESSAGE_FIELDS = (
	"last_message_at",
	"last_channel",
	"last_preview",
	"last_source_doctype",
	"last_source_name",
	"sender",
	"sender_name",
)
OWNER_FIELDS = {"CRM Lead": "lead_owner", "CRM Deal": "deal_owner"}
# an incoming call that asks for a call back
MISSED_CALL_STATUSES = ("No Answer", "Busy", "Failed", "Canceled")


@dataclass(frozen=True)
class Message:
	"""The latest inbound message an item shows: an email, a WhatsApp message or a missed call.

	`sender` is the email address or phone number it came from, `sender_name` the person's name.
	"""

	channel: str
	source_doctype: str
	source_name: str
	at: datetime
	preview: str | None = None
	sender: str | None = None
	sender_name: str | None = None

	def as_fields(self) -> dict:
		return {
			"last_message_at": self.at,
			"last_channel": self.channel,
			"last_preview": (self.preview or "")[:PREVIEW_LENGTH] or None,
			"last_source_doctype": self.source_doctype,
			"last_source_name": self.source_name,
			"sender": self.sender,
			"sender_name": self.sender_name,
		}


def add_inbound(doctype: str, docname: str, message: Message):
	"""Put the record at the top of each holder's Inbox, unread, ending any snooze or Done."""
	if doctype not in RECORD_DOCTYPES or is_unattended():
		return
	last_outbound_at = lock_record(doctype, docname)
	# synced after our reply, such as an email pulled late: already answered
	if last_outbound_at and get_datetime(last_outbound_at) >= message.at:
		return
	changed = {}
	for user in get_holders(doctype, docname):
		name = get_item_name(doctype, docname, user)
		if not name:
			name = insert_item(doctype, docname, user, {**REOPENED, **message.as_fields()})
		elif is_older(name, message.at):
			frappe.db.set_value(ITEM, name, REOPENED)
		else:
			frappe.db.set_value(ITEM, name, {**REOPENED, **message.as_fields()})
		changed.setdefault(user, []).append(name)
	notify(changed)


def clear(doctype: str, docname: str, at=None):
	"""A reply on any channel clears the record's open items for every holder."""
	if doctype not in RECORD_DOCTYPES:
		return
	at = get_datetime(at or now_datetime())
	items = frappe.get_all(
		ITEM,
		filters={
			"reference_doctype": doctype,
			"reference_name": docname,
			"status": ("!=", "Done"),
			"last_message_at": ("<=", at),
		},
		fields=["name", "user"],
	)
	set_items(items, CLEARED)


def sync_holders(doctype: str, docname: str):
	"""Open items follow the record's holders: new ones get it, removed ones lose it."""
	lock_record(doctype, docname)
	table = frappe.qb.DocType(ITEM)
	# a locking read: a plain one could miss an item another writer committed while we waited
	items = (
		frappe.qb.from_(table)
		.select(table.name, table.user, table.status, *(table[field] for field in MESSAGE_FIELDS))
		.where((table.reference_doctype == doctype) & (table.reference_name == docname))
		.orderby(table.last_message_at, order=frappe.qb.desc)
		.for_update()
		.run(as_dict=True)
	)
	open_items = [item for item in items if item.status != "Done"]
	if not open_items:
		return

	holders = set(get_holders(doctype, docname))
	changed = {}
	for item in open_items:
		if item.user not in holders:
			frappe.delete_doc(ITEM, item.name, ignore_permissions=True, force=True)
			changed.setdefault(item.user, []).append(item.name)

	latest = {field: open_items[0][field] for field in MESSAGE_FIELDS}
	held = {item.user: item for item in items}
	for user in holders:
		item = held.get(user)
		if not item:
			name = insert_item(doctype, docname, user, {**REOPENED, **latest})
		elif item.status == "Done" and item.last_message_at < latest["last_message_at"]:
			# their Done was for an older message; the newer one still needs a reply
			name = item.name
			frappe.db.set_value(ITEM, name, {**REOPENED, **latest})
		else:
			continue
		changed.setdefault(user, []).append(name)
	notify(changed)


def on_assignment_change(todo, method=None):
	"""ToDo hook: a new, closed or cancelled assignment moves the record's open items."""
	if todo.reference_type in RECORD_DOCTYPES and todo.reference_name:
		sync_holders(todo.reference_type, todo.reference_name)


def on_owner_change(doc, method=None):
	"""Lead/Deal hook: with no assignees the owner holds the items, so a new owner takes them."""
	if doc.has_value_changed(OWNER_FIELDS[doc.doctype]):
		sync_holders(doc.doctype, doc.name)


def move_to_deal(lead: str, deal: str):
	"""A converted lead's items go to its deal, then follow the deal's holders."""
	frappe.db.set_value(
		ITEM,
		{"reference_doctype": "CRM Lead", "reference_name": lead},
		{"reference_doctype": "CRM Deal", "reference_name": deal},
	)
	sync_holders("CRM Deal", deal)


def delete_items(doc, method=None):
	"""A deleted lead or deal leaves no items behind."""
	frappe.db.delete(ITEM, {"reference_doctype": doc.doctype, "reference_name": doc.name})


def return_snoozed():
	"""Scheduler: timed snoozes that have passed come back to the Inbox, unread."""
	items = frappe.get_all(
		ITEM,
		filters={"status": "Snoozed", "until_reply": 0, "snoozed_until": ("<=", now_datetime())},
		fields=["name", "user"],
	)
	set_items(items, REOPENED)


def set_items(items: list, values: dict, status: str | tuple | None = None):
	"""Write values on the items, only those still in `status` (a value or a filter) when given, and tell their users."""
	if not items:
		return
	filters = {"name": ("in", [item.name for item in items])}
	if status:
		filters["status"] = status
	frappe.db.set_value(ITEM, filters, values)
	changed = {}
	for item in items:
		changed.setdefault(item.user, []).append(item.name)
	notify(changed)


def get_holders(doctype: str, docname: str) -> list[str | None]:
	"""Open assignees, else the record owner, else Unassigned (None): reply alerts' rule."""
	# circular: crm.api.activity imports the call log, which imports this module
	from crm.api.activity.reply_alerts import recipients

	return recipients(doctype, docname) or [None]


def lock_record(doctype: str, docname: str):
	"""Lock the lead or deal row so that concurrent writers do not insert the same item twice.

	Returns its last_outbound_at.
	"""
	return frappe.db.get_value(doctype, docname, "last_outbound_at", for_update=True)


def get_item_name(doctype: str, docname: str, user: str | None) -> str | None:
	return frappe.db.get_value(
		ITEM,
		{"reference_doctype": doctype, "reference_name": docname, "user": user or ("is", "not set")},
		for_update=True,
	)


def insert_item(doctype: str, docname: str, user: str | None, values: dict) -> str:
	item = frappe.get_doc(
		{"doctype": ITEM, "user": user, "reference_doctype": doctype, "reference_name": docname, **values}
	)
	item.insert(ignore_permissions=True)
	return item.name


def is_older(name: str, at: datetime) -> bool:
	last = frappe.db.get_value(ITEM, name, "last_message_at")
	return bool(last and get_datetime(last) > at)
