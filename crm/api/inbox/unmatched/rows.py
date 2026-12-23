import hashlib

import frappe
from frappe.utils import now_datetime

from crm.api.inbox.items import ITEM_FIELDS
from crm.api.inbox.realtime import get_unmatched_filters, get_unmatched_since, notify
from crm.api.inbox.unmatched.senders import SenderMessage
from crm.api.inbox.unmatched.sources import UnlinkedMessages
from crm.api.inbox.writers import ITEM, REOPENED

ROW_FIELDS = list(dict.fromkeys((*ITEM_FIELDS, "sender", "sender_name")))


def add(message: SenderMessage | None):
	"""Put the sender's row at the top of each viewer's Unmatched, unread, even if they discarded it."""
	if not message:
		return
	changed = {user: [name] for user in message.users if (name := add_row(user, message))}
	notify(changed, watchers=False)


def add_row(user: str, message: SenderMessage) -> str | None:
	"""The row's name if the message is new to it; an older message (a late sync) changes nothing."""
	name = get_row_name(user, message.sender)
	values = {**message.message.as_fields(), **REOPENED, "is_discarded": 0, **get_sender_fields(message)}
	if insert_row(name, user, values):
		return name
	table = frappe.qb.DocType(ITEM)
	# one statement, so a concurrent older message cannot overwrite a newer one
	query = (
		frappe.qb.update(table)
		.where(table.name == name)
		.where(table.last_message_at.isnull() | (table.last_message_at < message.message.at))
	)
	for field, value in values.items():
		query = query.set(table[field], value)
	query.run()
	return name if frappe.db._cursor.rowcount else None


def insert_row(name: str, user: str, values: dict) -> bool:
	"""False when the row exists: its name is fixed per user and sender, so concurrent writers clash.

	Not `Document.insert`: on some Frappe versions a hash-named doctype retries a clash under a new name.
	"""
	now = now_datetime()
	row = {
		"name": name,
		"owner": "Administrator",
		"modified_by": "Administrator",
		"creation": now,
		"modified": now,
		"user": user,
		**values,
	}
	frappe.db.bulk_insert(ITEM, list(row), [list(row.values())], ignore_duplicates=True)
	return bool(frappe.db._cursor.rowcount)


def rebuild(sender: str):
	"""Point the sender's rows at their latest message still on no lead or deal, or delete them.

	Only existing rows change: a viewer who never had a row (machine mail, a discard that expired) gets none.
	"""
	table = frappe.qb.DocType(ITEM)
	old = (
		frappe.qb.from_(table)
		.select(table.name, table.user)
		.where(table.sender == sender)
		.where(table.reference_name.isnull())
		.for_update()
		.run(as_dict=True)
	)
	if not old:
		return
	latest = {}
	for one in UnlinkedMessages(sender, since=get_unmatched_since()).get_all():
		for user in one.users:
			latest[user] = one
	gone = [row.name for row in old if row.user not in latest]
	if gone:
		frappe.db.delete(ITEM, {"name": ("in", gone)})
	for row in old:
		if message := latest.get(row.user):
			values = {**message.message.as_fields(), **get_sender_fields(message)}
			frappe.db.set_value(ITEM, row.name, values, update_modified=False)
	notify({row.user: [row.name] for row in old}, watchers=False)


def discard(names: list[str]):
	"""Hide the user's own rows; a new message from the sender brings one back."""
	frappe.db.set_value(ITEM, {"name": ("in", names)}, {"is_discarded": 1, "is_read": 1})
	notify({frappe.session.user: names}, watchers=False)


def delete_expired():
	"""Daily: rows with no message for 30 days leave Unmatched; their messages stay."""
	frappe.db.delete(
		ITEM, {"reference_name": ("is", "not set"), "last_message_at": ("<", get_unmatched_since())}
	)


def get_sender_fields(message: SenderMessage) -> dict:
	"""Last, so the row keeps its sender key (lowercase address or E.164 number) whatever the Message carries."""
	return {"sender": message.sender, "sender_name": message.sender_name}


def get_row_name(user: str, sender: str) -> str:
	return hashlib.sha256(f"{user}\n{sender}".encode()).hexdigest()[:20]


def get_rows(user: str, start: int, page_length: int) -> list[dict]:
	"""The user's Unmatched rows, newest message first; name breaks ties, so pages never skip a row."""
	rows = frappe.get_all(
		ITEM,
		filters=get_unmatched_filters(user),
		fields=ROW_FIELDS,
		order_by="last_message_at desc, name desc",
		start=max(start, 0),
		page_length=page_length,
	)
	return [with_no_thread(row) for row in rows]


def get_row(user: str, name: str) -> dict | None:
	"""The user's own Unmatched row, as `get_rows` gives it; None for any other item."""
	rows = frappe.get_all(
		ITEM, filters={**get_unmatched_filters(user), "name": name}, fields=ROW_FIELDS, limit=1
	)
	return with_no_thread(rows[0]) if rows else None


def with_no_thread(row: dict) -> dict:
	"""An Unmatched row shows no thread count: its messages are on no record."""
	row.email_count = 0
	return row
