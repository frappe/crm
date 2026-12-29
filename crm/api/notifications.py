from collections import defaultdict
from html import unescape

import frappe
from frappe.query_builder import Order
from frappe.utils import strip_html_tags

from crm.fcrm.doctype.crm_notification.crm_notification import get_record_title

# The panel shows the latest ones; older history is never rendered, and
# loading all of it took seconds for users with thousands of notifications.
NOTIFICATIONS_PAGE_LENGTH = 50


@frappe.whitelist(methods=["GET"])
def get_notifications() -> list[dict]:
	"""The user's latest 50 CRM notifications, newest first.

	Each row opens `document_type` / `document_name` in CRM: a task's reminder or assignment
	opens the task. `reference_doctype` ("deal" or "lead") and `route_name` are deprecated.
	"""
	Notification = frappe.qb.DocType("CRM Notification")
	notifications = (
		frappe.qb.from_(Notification)
		.select(
			Notification.creation,
			Notification.from_user,
			Notification.to_user,
			Notification.type,
			Notification.read,
			Notification.message,
			Notification.notification_text,
			Notification.notification_type_doctype,
			Notification.notification_type_doc,
			Notification.reference_doctype,
			Notification.reference_name,
		)
		.where(Notification.to_user == frappe.session.user)
		.orderby(Notification.creation, order=Order.desc)
		.limit(NOTIFICATIONS_PAGE_LENGTH)
	).run(as_dict=True)

	from_users = {n.from_user for n in notifications if n.from_user}
	full_names = dict(
		frappe.get_all(
			"User", filters={"name": ["in", list(from_users)]}, fields=["name", "full_name"], as_list=True
		)
	)

	readable = get_readable_records(notifications)
	senders = get_reply_senders(notifications, readable)
	titles = {}

	_notifications = []
	for notification in notifications:
		record = (notification.reference_doctype, notification.reference_name)
		task = get_task(notification)
		if notification.reference_name and record not in titles:
			titles[record] = get_record_title(*record) if record in readable else notification.reference_name
		_notifications.append(
			{
				"creation": notification.creation,
				"from_user": {
					"name": notification.from_user,
					"full_name": full_names.get(notification.from_user),
				},
				"type": notification.type,
				"to_user": notification.to_user,
				"read": notification.read,
				"hash": get_hash(notification),
				"notification_text": notification.notification_text,
				"notification_type_doctype": notification.notification_type_doctype,
				"notification_type_doc": notification.notification_type_doc,
				"reference_doctype": ("deal" if notification.reference_doctype == "CRM Deal" else "lead"),
				"reference_name": notification.reference_name,
				"title": titles.get(record),
				"sender": senders.get(
					(notification.notification_type_doctype, notification.notification_type_doc, record)
				)
				or (notification.type == "Mention" and full_names.get(notification.from_user))
				or None,
				"preview": get_preview(notification),
				"route_name": ("Deal" if notification.reference_doctype == "CRM Deal" else "Lead"),
				"document_type": "CRM Task" if task else notification.reference_doctype,
				"document_name": task or notification.reference_name,
			}
		)

	return _notifications


def get_readable_records(notifications) -> set[tuple[str, str]]:
	"""The (doctype, name) records the notifications point at that the user can read."""
	names = defaultdict(set)
	for n in notifications:
		if n.reference_doctype and n.reference_name:
			names[n.reference_doctype].add(n.reference_name)

	readable = set()
	for doctype, doctype_names in names.items():
		if not frappe.db.exists("DocType", doctype, cache=True) or not frappe.has_permission(doctype, "read"):
			continue
		readable.update(
			(doctype, name)
			for name in frappe.get_list(
				doctype, filters={"name": ["in", list(doctype_names)]}, pluck="name", limit_page_length=0
			)
		)
	return readable


def get_reply_senders(notifications, readable=None) -> dict:
	"""Resolve senders only for messages attached to the same readable record."""
	if readable is None:
		readable = get_readable_records(notifications)
	docs = {"Communication": [], "WA Message": []}
	for n in notifications:
		if n.type == "Reply" and n.notification_type_doctype in docs:
			if (n.reference_doctype, n.reference_name) in readable:
				docs[n.notification_type_doctype].append(n.notification_type_doc)

	senders = {}
	for kind, names in docs.items():
		if not names:
			continue
		for row in _reply_rows(kind, names):
			record = (row.reference_doctype, row.reference_name)
			if record in readable:
				senders[(kind, row.name, record)] = row.full_name or row.address
	return senders


def _reply_rows(kind, names):
	message = frappe.qb.DocType(kind)
	query = frappe.qb.from_(message).where(message.name.isin(names))
	if kind == "Communication":
		reference = message.reference_name
		full_name, address = message.sender_full_name, message.sender
	else:
		if not frappe.db.table_exists("WA Message") or not frappe.db.table_exists("WA Profile"):
			return []
		profile = frappe.qb.DocType("WA Profile")
		query = query.left_join(profile).on(profile.name == message.to)
		reference = message.reference_docname
		full_name, address = profile.profile_name, profile.phone_number
	return query.select(
		message.name,
		message.reference_doctype,
		reference.as_("reference_name"),
		full_name.as_("full_name"),
		address.as_("address"),
	).run(as_dict=True)


def get_preview(notification) -> str:
	# The message itself for replies and mentions, what happened for everything else.
	has_message = notification.type in ("Reply", "Mention", "WhatsApp")
	text = (has_message and notification.message) or notification.notification_text or ""
	return " ".join(unescape(strip_html_tags(text)).split())[:200]


@frappe.whitelist(methods=["GET"])
def get_unread_count() -> int:
	"""How many of the user's CRM notifications are unread."""
	return frappe.db.count("CRM Notification", {"to_user": frappe.session.user, "read": 0})


@frappe.whitelist(methods=["POST"])
def mark_as_read(doc: str | None = None, docs: list[str] | None = None) -> None:
	"""Mark the user's unread notifications as read with a single update.

	Saving them one by one sent a realtime event per notification, and every
	open tab reloaded the list for each event. With neither argument, all of them.

	doc: one comment or notification_type_doc whose notifications to mark.
	docs: several of them.
	"""
	user = frappe.session.user
	filters = {"to_user": user, "read": 0}
	docs = [doc] if doc else docs
	if docs:
		names = frappe.get_all(
			"CRM Notification",
			filters=filters,
			or_filters={"comment": ["in", docs], "notification_type_doc": ["in", docs]},
			pluck="name",
		)
		if not names:
			return
		filters["name"] = ["in", names]

	frappe.db.set_value("CRM Notification", filters, "read", 1, update_modified=False)
	frappe.publish_realtime("crm_notification", user=user, after_commit=True)


def get_hash(notification):
	_hash = ""
	if notification.type == "Mention" and notification.notification_type_doc:
		# "<tab>/<row>" opens the tab and scrolls to the comment or note.
		tab = "notes" if notification.notification_type_doctype == "FCRM Note" else "comments"
		_hash = f"#{tab}/{notification.notification_type_doc}"

	if notification.type == "WhatsApp" or (
		notification.type == "Reply" and notification.notification_type_doctype == "WA Message"
	):
		_hash = "#whatsapp"

	if notification.type == "Reply" and notification.notification_type_doctype == "Communication":
		_hash = "#emails"

	return _hash


def get_task(notification) -> str | None:
	"""The task a reminder or a task assignment is about; it opens in its dialog. None for any other."""
	if notification.notification_type_doctype != "CRM Task" or not notification.notification_type_doc:
		return None
	if notification.type == "Reminder":
		return notification.notification_type_doc
	if notification.type == "Assignment" and "has been removed by" not in (notification.message or ""):
		return notification.notification_type_doc
	return None
