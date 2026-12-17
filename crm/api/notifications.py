import frappe

from crm.api import me
from crm.api.deprecation import moved_to
from crm.api.me.notifications import (  # released import path
	NOTIFICATIONS_PAGE_LENGTH,
	get_hash,
	get_preview,
	get_reply_senders,
	get_task,
)


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(me.get_notifications)
def get_notifications():
	return me.get_notifications()


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(me.get_unread_count)
def get_unread_count() -> int:
	return me.get_unread_count()


@frappe.whitelist(methods=["POST"])
@moved_to(me.mark_as_read)
def mark_as_read(doc: str | None = None, docs: list[str] | None = None):
	return me.mark_as_read(doc, docs)
