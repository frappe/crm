from typing import Literal

import frappe

from crm.api.inbox import actions
from crm.api.inbox.items import InboxQuery, check_page_length
from crm.api.inbox.realtime import get_counts as get_user_counts
from crm.api.inbox.unmatched import link as unmatched
from crm.api.inbox.unmatched.matches import get_possible_matches as get_unmatched_matches
from crm.api.inbox.unmatched.pane import get_sender_messages as get_unmatched_messages
from crm.api.inbox.unmatched.rows import get_row as get_unmatched_row
from crm.api.inbox.unmatched.rows import get_rows as get_unmatched_rows
from crm.api.inbox.views import get_view_counts as get_pinned_view_counts

Folder = Literal["Inbox", "Snoozed", "Done", "Unmatched"]
Scope = Literal["me", "unassigned", "all", "user"]
Channel = Literal["Email", "WhatsApp", "Call"]


@frappe.whitelist(methods=["GET"])
def get_items(
	folder: Folder = "Inbox",
	scope: Scope = "me",
	user: str | None = None,
	channel: Channel | None = None,
	unread: bool = False,
	start: int = 0,
	page_length: int = 20,
) -> list[dict]:
	"""Inbox items on leads and deals the user can read, newest message first.

	One item is one lead or deal in one user's Inbox; `user` is empty for Unassigned. Each row has
	the item fields (`name`, `user`, `reference_doctype`, `reference_name`, `status`,
	`snoozed_until`, `until_reply`, `is_read`, `last_message_at`, `last_channel`, `last_preview`,
	`last_source_doctype`, `last_source_name`, `sender`, `sender_name`), the record's `title` and
	`email_count`. `sender` is the email address or phone number the latest message came from,
	`sender_name` the person's name (empty when unknown). `email_count` is the emails in the latest
	email's thread on the record (same subject without Re:/Fwd:, a deal's lead's emails too); 0 when
	the latest message is no email.
	The "Unmatched" folder lists the user's own rows for senders that match no lead or deal, from
	the last 30 days: no reference and no `title`, but `sender` (an email address or an E.164
	phone number), `sender_name` and `email_count` 0; `scope`, `user`, `channel` and `unread` do
	not apply.
	folder: "Inbox" (open), "Snoozed", "Done" or "Unmatched".
	scope: "me" (the default), "unassigned", "all" (every item the user can see) or "user".
	user: the teammate whose items to list, with scope "user".
	channel: only items whose latest message is "Email", "WhatsApp" or "Call".
	unread: true for unread items only.
	start: rows to skip, for paging.
	page_length: rows to return, 1 to 100.
	"""
	if folder == "Unmatched":
		check_page_length(page_length)
		return get_unmatched_rows(frappe.session.user, start, page_length)
	return InboxQuery(folder, scope, user, channel, unread).get_rows(start, page_length)


@frappe.whitelist(methods=["GET"])
def get_item(name: str) -> dict:
	"""One Inbox item as a `get_items` row, in any folder, of any holder.

	The user must be able to read the item's lead or deal. The user's own Unmatched row comes as
	an Unmatched `get_items` row, with `sender` and `sender_name`. Fails with DoesNotExistError
	when the item is missing or the user cannot see it.
	name: the CRM Inbox Item name, as in an /crm/inbox/<name> link.
	"""
	return get_unmatched_row(frappe.session.user, name) or InboxQuery().get_row(name)


@frappe.whitelist(methods=["GET"])
def get_counts() -> dict:
	"""The current user's open Inbox, snoozed and Unmatched counts.

	The Inbox count is open items, read or unread. Returns {"inbox": int, "snoozed": int, "unmatched": int}.
	"""
	return get_user_counts(frappe.session.user)


@frappe.whitelist(methods=["GET"])
def get_view_counts() -> dict[str, int]:
	"""Unread open Inbox items in each of the user's pinned saved Inbox views.

	A saved Inbox view is a CRM View Settings row with dt "CRM Inbox Item" and route_name "Inbox";
	its filters hold the Inbox's own keys: scope, user, channel and unread. A view's count is the
	leads and deals it lists in the Inbox folder that are unread, with the get_items read check.
	Returns {<view name>: int}, at most 50 views.
	"""
	return get_pinned_view_counts()


@frappe.whitelist(methods=["POST"])
def mark_done(items: list[str]) -> None:
	"""Mark Inbox items done; a new inbound message brings them back.

	Works on the user's own items, and on Unassigned items, which it clears for everyone.
	items: CRM Inbox Item names, at most 100.
	"""
	actions.mark_done(items)


@frappe.whitelist(methods=["POST"])
def snooze(items: list[str], until: str | None = None, until_reply: bool = False) -> None:
	"""Hide the user's own Inbox items until a time or until the customer replies.

	A new inbound message always ends the snooze. Snoozed items take the new time; a done item fails.
	items: CRM Inbox Item names, at most 100.
	until: a future datetime ("2026-12-17 09:00:00") when they come back.
	until_reply: true to keep them snoozed until a new inbound message.
	"""
	actions.snooze(items, until, until_reply)


@frappe.whitelist(methods=["POST"])
def unsnooze(items: list[str]) -> None:
	"""Move the user's own snoozed Inbox items back to the Inbox now.

	Their read state stays. Items already back in the Inbox stay as they are; a done item fails.
	items: CRM Inbox Item names, at most 100.
	"""
	actions.unsnooze(items)


@frappe.whitelist(methods=["POST"])
def mark_read(items: list[str]) -> None:
	"""Mark the user's own Inbox items read.

	items: CRM Inbox Item names, at most 100.
	"""
	actions.set_read(items, True)


@frappe.whitelist(methods=["POST"])
def mark_unread(items: list[str]) -> None:
	"""Mark the user's own Inbox items unread.

	items: CRM Inbox Item names, at most 100.
	"""
	actions.set_read(items, False)


@frappe.whitelist(methods=["GET"])
def get_sender_messages(item: str, channel: Channel) -> list[dict]:
	"""An Unmatched row's sender's messages on one channel, newest first, at most 50.

	Only the messages on no lead or deal that the user can see: emails on their email accounts,
	WhatsApp for Sales Managers, calls they received (all missed calls for a manager).
	Email and Call rows have the record timeline's row shape (type, key, timestamp, author, data);
	WhatsApp rows are WA Message fields (name, direction, from, to, creation, message, mime_type,
	media_url, status, message_id, context_message_id, reply_to_message).
	item: the user's own Unmatched CRM Inbox Item.
	channel: "Email", "WhatsApp" or "Call".
	"""
	return get_unmatched_messages(item, channel)


@frappe.whitelist(methods=["GET"])
def get_possible_matches(item: str, limit: int = 5) -> list[dict]:
	"""Leads and deals that may be an Unmatched row's sender, best first.

	Looks for the sender's exact email address (on the lead, the deal or a contact of the deal),
	the same phone number in any format, the same company email domain (not free mail such as
	gmail.com; on a lead, deal, contact or organization website) and a similar name. A contact
	stands for its deals and a converted lead for its deal; only records the user can write come.
	Rows: {"doctype": "CRM Lead" | "CRM Deal", "name", "title", "status", "reason": "email" |
	"phone" | "domain" | "name", "matched_on"}: one per record, its strongest reason, then the newest
	first; `matched_on` is the address, the number as stored, the domain or the stored name.
	item: the user's own Unmatched CRM Inbox Item.
	limit: rows to return, 1 to 10.
	"""
	return get_unmatched_matches(item, limit)


@frappe.whitelist(methods=["POST"])
def link(
	items: list[str],
	reference_doctype: Literal["CRM Lead", "CRM Deal"],
	reference_name: str,
	add_to_record: bool = True,
) -> dict:
	"""Move Unmatched senders' messages onto a lead or deal.

	Moves each sender's messages that are on no lead or deal and that the user can see, then
	rebuilds the sender's rows: a row stays only for a user who still sees an unlinked message.
	The record's normal Inbox item follows. Needs write access to the record.
	Returns {"moved": int (messages moved), "added_to_record": int (addresses or numbers added)}.
	items: the user's own Unmatched CRM Inbox Item names, at most 100.
	reference_doctype: "CRM Lead" or "CRM Deal".
	reference_name: the lead or deal.
	add_to_record: add each address or number to the record (the lead's empty email or phone, else the deal's primary contact), so new messages match by themselves.
	"""
	return unmatched.link(items, reference_doctype, reference_name, add_to_record)


@frappe.whitelist(methods=["POST"])
def discard(items: list[str]) -> None:
	"""Hide Unmatched rows for the user only.

	The messages stay, and a new message from the sender brings its row back.
	items: the user's own Unmatched CRM Inbox Item names, at most 100.
	"""
	unmatched.discard(items)
