from typing import Literal

import frappe

from crm.api.inbox import actions
from crm.api.inbox.items import InboxQuery
from crm.api.inbox.realtime import get_counts as get_user_counts

Folder = Literal["Inbox", "Snoozed", "Done"]
Scope = Literal["me", "unassigned", "all", "user"]
Channel = Literal["Email", "WhatsApp", "Call"]


@frappe.whitelist(methods=["GET"])
def get_items(
	folder: Folder = "Inbox",
	scope: Scope = "me",
	user: str | None = None,
	channel: Channel | None = None,
	start: int = 0,
	page_length: int = 20,
) -> list[dict]:
	"""Inbox items on leads and deals the user can read, newest message first.

	One item is one lead or deal in one user's Inbox; `user` is empty for Unassigned. Each row has
	the item fields (`name`, `user`, `reference_doctype`, `reference_name`, `status`,
	`snoozed_until`, `until_reply`, `is_read`, `last_message_at`, `last_channel`, `last_preview`,
	`last_source_doctype`, `last_source_name`) and the record's `title`.
	folder: "Inbox" (open), "Snoozed" or "Done".
	scope: "me" (the default), "unassigned", "all" (every item the user can see) or "user".
	user: the teammate whose items to list, with scope "user".
	channel: only items whose latest message is "Email", "WhatsApp" or "Call".
	start: rows to skip, for paging.
	page_length: rows to return, 1 to 100.
	"""
	return InboxQuery(folder, scope, user, channel).get_rows(start, page_length)


@frappe.whitelist(methods=["GET"])
def get_counts() -> dict:
	"""The current user's open Inbox count (read or unread) and snoozed count.

	Returns {"inbox": int, "snoozed": int}.
	"""
	return get_user_counts(frappe.session.user)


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

	A new inbound message always ends the snooze.
	items: CRM Inbox Item names, at most 100.
	until: a future datetime ("2026-12-17 09:00:00") when they come back.
	until_reply: true to keep them snoozed until a new inbound message.
	"""
	actions.snooze(items, until, until_reply)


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
