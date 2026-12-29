import frappe
from frappe.query_builder import Order

from crm.api.inbox.unmatched.senders import (
	equals_ignoring_case,
	get_email_audience,
	get_email_key,
	is_system_user,
)
from crm.utils import is_automated_email_sender

# each record found is checked for each user of the mailbox
MAX_RECORDS = 50


def link_to_sender_record(doc, method=None):
	"""Communication hook: a received email with no reference goes on the deal or lead its sender belongs to.

	As the phone lookup does: a deal whose primary contact has the address, else a lead with it,
	most recently modified first. An email that already has a reference keeps it. Only mail of a CRM
	mailbox (a CRM user is on it, or it makes leads from incoming mail): a personal or accounts@
	mailbox stays off records, and so do auto-replies, machine mail and our own users' mail.
	The record must be one that a user of the mailbox can read: anyone can type an address on their own
	record, and the record's readers see the email.
	"""
	if doc.communication_type != "Communication" or doc.sent_or_received != "Received":
		return
	if doc.reference_doctype or doc.reference_name:
		return
	# the sender can come from a Reply-To header, which names anyone. Newer Frappe also gives the real one
	address = get_email_key(doc.flags.from_email if "from_email" in doc.flags else doc.sender)
	if not address or not is_crm_email(doc, address):
		return
	match = find_record_by_email(address, get_email_audience(doc.email_account))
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


def find_record_by_email(address: str, readers: list[str] | None = None) -> tuple[str, str] | None:
	"""The (doctype, name) of the latest deal, else lead, with this address that one of the readers can read.

	No readers is a shared mailbox that makes leads: every record counts."""
	for doctype, names in (("CRM Deal", find_deals(address)), ("CRM Lead", find_leads(address))):
		for name in names:
			if not readers or any(
				frappe.has_permission(doctype, "read", name, user=user) for user in readers
			):
				return doctype, name
	return None


def find_leads(address: str) -> list[str]:
	lead = frappe.qb.DocType("CRM Lead")
	return (
		frappe.qb.from_(lead)
		.select(lead.name)
		.where(equals_ignoring_case(lead.email, address))
		.orderby(lead.modified, order=Order.desc)
		.limit(MAX_RECORDS)
		.run(pluck=True)
	)


def find_deals(address: str) -> list[str]:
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
		return []
	deal = frappe.qb.DocType("CRM Deal")
	link = frappe.qb.DocType("CRM Contacts")
	return (
		frappe.qb.from_(link)
		.join(deal)
		.on(deal.name == link.parent)
		.select(deal.name)
		.where((link.parenttype == "CRM Deal") & (link.is_primary == 1) & link.contact.isin(list(contacts)))
		.orderby(deal.modified, order=Order.desc)
		.limit(MAX_RECORDS)
		.run(pluck=True)
	)
