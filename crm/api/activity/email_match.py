import frappe
from frappe.query_builder import Order

from crm.api.inbox.unmatched.senders import (
	equals_ignoring_case,
	get_email_audience,
	get_email_key,
	is_system_user,
)
from crm.utils import is_automated_email_sender


def link_to_sender_record(doc, method=None):
	"""Communication hook: a received email with no reference goes on the deal or lead its sender belongs to.

	As the phone lookup does: a deal whose primary contact has the address, else a lead with it,
	most recently modified first. An email that already has a reference keeps it. Only mail of a CRM
	mailbox (a CRM user is on it, or it makes leads from incoming mail): a personal or accounts@
	mailbox stays off records, and so do auto-replies, machine mail and our own users' mail.
	"""
	if doc.communication_type != "Communication" or doc.sent_or_received != "Received":
		return
	if doc.reference_doctype or doc.reference_name:
		return
	address = get_email_key(doc.sender)
	if not address or not is_crm_email(doc, address):
		return
	match = find_record_by_email(address)
	if match:
		doc.reference_doctype, doc.reference_name = match
		doc.save(ignore_permissions=True)


def is_crm_email(doc, address: str) -> bool:
	if doc.flags.get("is_auto_submitted") or is_automated_email_sender(address) or is_system_user(address):
		return False
	return bool(doc.email_account) and is_crm_mailbox(doc.email_account)


def is_crm_mailbox(email_account: str) -> bool:
	if frappe.get_cached_value("Email Account", email_account, "create_lead_from_incoming_email"):
		return True
	return bool(get_email_audience(email_account))


def find_record_by_email(address: str) -> tuple[str, str] | None:
	"""The (doctype, name) of the deal or lead with this address. Not permission-filtered: server-side linking only."""
	if deal := find_deal(address):
		return "CRM Deal", deal
	lead = frappe.qb.DocType("CRM Lead")
	leads = (
		frappe.qb.from_(lead)
		.select(lead.name)
		.where(equals_ignoring_case(lead.email, address))
		.orderby(lead.modified, order=Order.desc)
		.limit(1)
		.run(pluck=True)
	)
	return ("CRM Lead", leads[0]) if leads else None


def find_deal(address: str) -> str | None:
	row = frappe.qb.DocType("Contact Email")
	contact = frappe.qb.DocType("Contact")
	contacts = set(
		frappe.qb.from_(row)
		.select(row.parent)
		.where((row.parenttype == "Contact") & equals_ignoring_case(row.email_id, address))
		.run(pluck=True)
	)
	contacts.update(
		frappe.qb.from_(contact)
		.select(contact.name)
		.where(equals_ignoring_case(contact.email_id, address))
		.run(pluck=True)
	)
	if not contacts:
		return None
	deal = frappe.qb.DocType("CRM Deal")
	link = frappe.qb.DocType("CRM Contacts")
	deals = (
		frappe.qb.from_(link)
		.join(deal)
		.on(deal.name == link.parent)
		.select(deal.name)
		.where((link.parenttype == "CRM Deal") & (link.is_primary == 1) & link.contact.isin(list(contacts)))
		.orderby(deal.modified, order=Order.desc)
		.limit(1)
		.run(pluck=True)
	)
	return deals[0] if deals else None
