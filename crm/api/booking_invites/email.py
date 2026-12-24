import re

import frappe

from crm.api.booking_invites.invites import converted_lead_of, hash_token, mark_shared

TOKEN = re.compile(r"\binvite=([A-Za-z0-9_-]+)")
RECORD_DOCTYPES = ("CRM Lead", "CRM Deal")


def on_communication(doc, method=None):
	"""Mark the booking links in a sent email as shared by Email, if they belong to its record."""
	if "invite=" not in (doc.content or "") or not is_sent_record_email(doc):
		return
	hashes = {hash_token(token) for token in TOKEN.findall(doc.content)}
	if not hashes:
		return
	records = {
		(doc.reference_doctype, doc.reference_name),
		*converted_lead_of(doc.reference_doctype, doc.reference_name),
	}
	for name in frappe.get_all(
		"CRM Booking Invite", filters={"token_hash": ["in", list(hashes)]}, pluck="name"
	):
		invite = frappe.get_doc("CRM Booking Invite", name)
		if (invite.reference_doctype, invite.reference_docname) in records:
			mark_shared(invite, "Email")


def is_sent_record_email(doc) -> bool:
	return (
		doc.communication_type == "Communication"
		and doc.communication_medium == "Email"
		and doc.sent_or_received == "Sent"
		and doc.reference_doctype in RECORD_DOCTYPES
		and bool(doc.reference_name)
	)
