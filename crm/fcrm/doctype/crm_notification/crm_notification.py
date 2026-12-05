# Copyright (c) 2024, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import escape_html


class CRMNotification(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		comment: DF.Link | None
		from_user: DF.Link | None
		message: DF.HTMLEditor | None
		notification_text: DF.Text | None
		notification_type_doc: DF.DynamicLink | None
		notification_type_doctype: DF.Link | None
		read: DF.Check
		reference_doctype: DF.Link | None
		reference_name: DF.DynamicLink | None
		to_user: DF.Link
		type: DF.Literal["Mention", "Task", "Assignment", "WhatsApp", "Automation", "Reply", "Reminder"]
	# end: auto-generated types

	def on_update(self):
		if self.to_user:
			frappe.publish_realtime("crm_notification", user=self.to_user, after_commit=True)


def get_permission_query_conditions(user=None):
	if not user:
		user = frappe.session.user

	if user == "Administrator" or "System Manager" in frappe.get_roles(user):
		return ""

	return f"`tabCRM Notification`.`to_user` = {frappe.db.escape(user)}"


def has_permission(doc, ptype, user):
	if not user:
		user = frappe.session.user

	if user == "Administrator" or "System Manager" in frappe.get_roles(user):
		return True

	if ptype == "create":
		return False

	if not doc.to_user:
		return True

	return doc.to_user == user


def notify_user(notification):
	"""
	Notify the assigned user
	"""
	notification = frappe._dict(notification)
	if notification.owner == notification.assigned_to:
		return

	values = frappe._dict(
		doctype="CRM Notification",
		from_user=notification.owner,
		to_user=notification.assigned_to,
		type=notification.notification_type,
		message=notification.message,
		notification_text=notification.notification_text,
		notification_type_doctype=notification.reference_doctype,
		notification_type_doc=notification.reference_docname,
		reference_doctype=notification.redirect_to_doctype,
		reference_name=notification.redirect_to_docname,
	)

	if frappe.db.exists("CRM Notification", values):
		return
	frappe.get_doc(values).insert(ignore_permissions=True)


def get_record_title(doctype: str, name: str) -> str:
	if doctype == "CRM Lead":
		title = frappe.db.get_value(doctype, name, "lead_name")
	elif doctype == "CRM Deal":
		deal = frappe.db.get_value(doctype, name, ["organization", "lead_name"], as_dict=True)
		title = deal and (deal.organization or deal.lead_name)
	elif frappe.db.exists("DocType", doctype, cache=True):
		title_field = frappe.get_meta(doctype).title_field
		title = title_field and frappe.db.get_value(doctype, name, title_field)
	else:
		title = None
	return title or name


def record_label(doctype: str) -> str:
	"""How notifications name a record's doctype: "lead" and "deal", any other doctype by its name."""
	return {"CRM Lead": _("lead"), "CRM Deal": _("deal")}.get(doctype) or _(doctype)


def highlight(text: str) -> str:
	return f'<span class="font-medium text-ink-gray-9">{escape_html(text)}</span>'


def notification_html(text: str) -> str:
	return f'<div class="mb-2 leading-5 text-ink-gray-5"><span>{text}</span></div>'


def delete_notifications(doc, method=None):
	"""
	Delete the notifications that name a record being deleted.

	A notification is a message to a person, not data the record depends on, but it names
	the record through Dynamic Links, so it would make `delete_doc` refuse the delete.
	`on_trash` runs before that check, and the notifications may belong to other users.
	"""
	recipients = set()
	for filters in (
		{"reference_doctype": doc.doctype, "reference_name": doc.name},
		{"notification_type_doctype": doc.doctype, "notification_type_doc": doc.name},
	):
		recipients.update(frappe.get_all("CRM Notification", filters=filters, pluck="to_user"))
		frappe.db.delete("CRM Notification", filters)

	# the list and the unread count reload on this event, as when a notification is saved
	for user in recipients - {None, ""}:
		frappe.publish_realtime("crm_notification", user=user, after_commit=True)


def on_doctype_update():
	# Not search_index on to_user (what Notification Log uses): for a user with
	# thousands of notifications the database skips that index and scans the whole
	# table to count unread ones. Adding `read` lets the count come from the index
	# alone. `read` is quoted because it is a reserved word in SQL.
	frappe.db.add_index("CRM Notification", ["to_user", "`read`"], "to_user_read_index")
