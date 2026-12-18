import frappe

from crm.api.inbox.unmatched import rows
from crm.api.inbox.unmatched.senders import from_call, from_email, from_whatsapp, get_email_key, get_phone_key
from crm.api.inbox.writers import MISSED_CALL_STATUSES
from crm.utils import is_unattended


def on_email(doc, method=None):
	"""Communication hook: a received email on no record goes to Unmatched.

	Frappe's mail receiver sets `is_auto_submitted` from the mail's headers, where it has that flag.
	"""
	if not is_unattended():
		rows.add(from_email(doc, doc.flags.get("is_auto_submitted")))


def on_email_update(doc, method=None):
	"""Communication hook: an email put on a record leaves its sender's Unmatched rows."""
	if is_unattended() or doc.sent_or_received != "Received" or not doc.reference_name:
		return
	before = doc.get_doc_before_save()
	if before and not before.reference_name:
		rows.rebuild(get_email_key(doc.sender))


def on_whatsapp_message(doc, method=None):
	"""WA Message hook: an incoming message from a number on no record goes to Unmatched."""
	if is_unattended() or doc.reference_docname:
		return
	if frappe.get_cached_value("WA Account", doc.whatsapp_account, "app") != "crm":
		return
	profile = frappe.db.get_value("WA Profile", doc.to, ["phone_number", "profile_name"], as_dict=True)
	if profile:
		rows.add(from_whatsapp(doc, profile.phone_number, profile.profile_name))


def on_call(call):
	"""A missed call from a number on no record goes to Unmatched; linking it later takes it out."""
	if is_unattended() or call.type != "Incoming" or call.status not in MISSED_CALL_STATUSES:
		return
	# linking a sender's calls rebuilds its rows once, after all of them
	if call.flags.skip_unmatched_rebuild:
		return
	before = call.get_doc_before_save()
	if not call.get_crm_references():
		if not before or before.status != call.status:
			rows.add(from_call(call))
	elif before and not before.get_crm_references():
		rows.rebuild(get_phone_key(call.get("from")))
