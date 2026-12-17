from typing import Literal

import frappe
from frappe import _

from crm.api.contact import ui
from crm.api.contact.deal_sync import (  # released import path
	add_deal_version,
	update_deals_email_mobile_no,
	validate,
)
from crm.api.deprecation import moved_to

ContactField = Literal["email", "mobile_no", "phone"]
LINKED_DEALS_LIMIT = 100


@frappe.whitelist(methods=["GET", "POST"])
@frappe.read_only()
def get_linked_deals(contact: str, limit: int = LINKED_DEALS_LIMIT) -> list[dict]:
	"""Return the deals that list a contact, last changed first.

	Only deals the user can read. Each has name, organization, organization_logo, currency, deal_value, status, email,
	mobile_no, deal_owner, deal_owner_name and modified. It goes in the next major release:
	use crm.api.record.get_connections. POST still works for old callers.
	contact: the Contact's name.
	limit: the most deals to return, 1 to 100; default 100.
	"""
	if not frappe.has_permission("Contact", "read", contact):
		frappe.throw(_("Not permitted"), frappe.PermissionError)

	return frappe.get_list(
		"CRM Deal",
		filters=[["CRM Contacts", "contact", "=", contact]],
		fields=[
			"name",
			"organization",
			"organization.organization_logo as organization_logo",
			"currency",
			"deal_value",
			"status",
			"email",
			"mobile_no",
			"deal_owner",
			"deal_owner.full_name as deal_owner_name",
			"modified",
		],
		order_by="modified desc",
		distinct=True,
		limit_page_length=min(max(limit, 1), LINKED_DEALS_LIMIT),
	)


@frappe.whitelist(methods=["POST"])
def add_email_or_phone(contact: str, field: ContactField, value: str) -> bool:
	"""Add an email or a phone number to a contact; return True.

	The first email, or the first number, becomes the primary one. Needs write access
	to the contact.
	contact: the Contact's name.
	field: "email" for an email; "mobile_no" or "phone" for a phone number.
	value: the email address or the phone number.
	"""
	contact_doc = get_contact_to_change(contact)
	if field == "email":
		is_primary = int(not contact_doc.email_ids)
		contact_doc.append("email_ids", {"email_id": value, "is_primary": is_primary})
	elif field in ("mobile_no", "phone"):
		is_primary = int(not contact_doc.phone_nos)
		contact_doc.append("phone_nos", {"phone": value, "is_primary_mobile_no": is_primary})
	else:
		frappe.throw(_("Invalid field"))

	contact_doc.save()
	return True


@frappe.whitelist(methods=["POST"])
def set_primary_email_or_phone(contact: str, field: ContactField, value: str) -> bool:
	"""Make one of a contact's emails or phone numbers the primary one; return True.

	A deal with this contact as its primary contact takes the new email and mobile number.
	Needs write access to the contact. When such a deal has WhatsApp messages with the old
	number, or the new number's chat is on another lead or deal, it fails unless the request
	also has `confirm_whatsapp_recipient_change=1`.
	contact: the Contact's name.
	field: "email" for the primary email, "mobile_no" for the primary mobile number,
	"phone" for the primary phone number.
	value: an email address or a phone number the contact already has.
	"""
	contact_doc = get_contact_to_change(contact)
	if field == "email":
		for email in contact_doc.email_ids:
			email.is_primary = int(email.email_id == value)
	elif field in ("mobile_no", "phone"):
		flag = "is_primary_mobile_no" if field == "mobile_no" else "is_primary_phone"
		for phone in contact_doc.phone_nos:
			phone.set(flag, int(phone.phone == value))
	else:
		frappe.throw(_("Invalid field"))

	contact_doc.save()
	return True


def get_contact_to_change(contact: str):
	if not frappe.has_permission("Contact", "write", contact):
		frappe.throw(_("Not permitted"), frappe.PermissionError)
	return frappe.get_doc("Contact", contact)


@frappe.whitelist(methods=["POST"])
@moved_to(add_email_or_phone)
def create_new(contact: str, field: str, value: str):
	return add_email_or_phone(contact, field, value)


@frappe.whitelist(methods=["POST"])
@moved_to(set_primary_email_or_phone)
def set_as_primary(contact: str, field: str, value: str):
	return set_primary_email_or_phone(contact, field, value)


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(ui.search_emails)
def search_emails(txt: str):
	return ui.search_emails(txt)
