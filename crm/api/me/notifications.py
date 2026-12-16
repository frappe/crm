from collections import defaultdict
from html import unescape

import frappe
from frappe.query_builder import Order
from frappe.utils import strip_html_tags

from crm.fcrm.doctype.crm_notification.crm_notification import get_record_title

# The panel shows the latest ones; older history is never rendered, and
# loading all of it took seconds for users with thousands of notifications.
NOTIFICATIONS_PAGE_LENGTH = 50


def get_latest_notifications(user: str) -> list[dict]:
	"""The latest `NOTIFICATIONS_PAGE_LENGTH` notifications of `user`, newest first, as panel rows."""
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
		.where(Notification.to_user == user)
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
				"sender": senders.get(notification.notification_type_doc)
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


def get_reply_senders(notifications, readable: set[tuple[str, str]] | None = None) -> dict:
	"""Who sent each replied email or WhatsApp message, only for messages on a record the user can read."""
	# Customers are rarely users, so the name comes from the email or WhatsApp message.
	if readable is None:
		readable = get_readable_records(notifications)
	docs = {"Communication": [], "WA Message": []}
	for n in notifications:
		if n.type == "Reply" and n.notification_type_doctype in docs:
			docs[n.notification_type_doctype].append(n.notification_type_doc)

	senders = {}
	if docs["Communication"]:
		for c in frappe.get_all(
			"Communication",
			filters={"name": ["in", docs["Communication"]]},
			fields=["name", "sender_full_name", "sender", "reference_doctype", "reference_name"],
		):
			if (c.reference_doctype, c.reference_name) in readable:
				senders[c.name] = c.sender_full_name or c.sender
	if docs["WA Message"]:
		profiles = frappe.qb.DocType("WA Profile")
		messages = frappe.qb.DocType("WA Message")
		for m in (
			frappe.qb.from_(messages)
			.left_join(profiles)
			.on(profiles.name == messages.to)
			.select(
				messages.name,
				messages.reference_doctype,
				messages.reference_docname,
				profiles.profile_name,
				profiles.phone_number,
			)
			.where(messages.name.isin(docs["WA Message"]))
		).run(as_dict=True):
			if (m.reference_doctype, m.reference_docname) in readable:
				senders[m.name] = m.profile_name or m.phone_number
	return senders


def get_preview(notification) -> str:
	# The message itself for replies and mentions, what happened for everything else.
	has_message = notification.type in ("Reply", "Mention", "WhatsApp")
	text = (has_message and notification.message) or notification.notification_text or ""
	return " ".join(unescape(strip_html_tags(text)).split())[:200]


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

	if notification.type == "Booking":
		_hash = "#events"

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
