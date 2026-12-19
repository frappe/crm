import frappe

from crm.api.setup import email_leads, import_notes

MAX_CANDIDATES = 200


@frappe.whitelist(methods=["POST"])
def finish_email_setup(email_account: str) -> dict:
	"""Make a connected mailbox the default and keep its senders out of leads.

	New senders become leads only after `create_leads_from_senders`, so the first synced
	messages do not all turn into leads. Returns name, email_id, enable_incoming,
	enable_outgoing, default_incoming, default_outgoing and create_lead_from_incoming_email.
	email_account: the Email Account just connected.
	"""
	return email_leads.finish_email_setup(email_account)


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_lead_candidates(email_account: str, limit: int = 100) -> list[dict]:
	"""Return the people who emailed the mailbox and could become leads, latest first.

	Each row has email, sender_name, subject (of the latest email), last_message_at and
	messages (a count). Machine mail, the site's users, senders that already have a lead and
	mail already on a lead or deal are left out.
	email_account: the Email Account whose synced mail is read.
	limit: the most rows to return, at most 200.
	"""
	return email_leads.get_lead_candidates(email_account, min(max(limit, 1), MAX_CANDIDATES))


@frappe.whitelist(methods=["POST"])
def create_leads_from_senders(
	email_account: str, senders: list[str], create_lead_from_incoming_email: bool = True
) -> dict:
	"""Make a lead for each picked sender and move their emails onto it.

	Then turns on "new senders become leads" for the mailbox, unless told not to. Returns
	leads (rows of name, email and lead_name), skipped (senders with a lead already, no mail
	in the mailbox, or machine mail) and create_lead_from_incoming_email.
	email_account: the Email Account the senders wrote to.
	senders: email addresses from `get_lead_candidates`, at most 100; may be empty.
	create_lead_from_incoming_email: false keeps new senders out of leads.
	"""
	return email_leads.create_leads_from_senders(email_account, senders, create_lead_from_incoming_email)


@frappe.whitelist(methods=["POST"])
def add_import_notes(data_import: str, column: str) -> dict:
	"""Add a note to each lead a lead import made, from one column of its file.

	The note's title is the column name. A lead that already has a note with that title is
	skipped, so calling again is safe. Returns notes (how many were added) and queued: an
	import of more than 500 leads adds its notes in a background job, and notes is then the
	number of leads it looks at.
	data_import: the finished Data Import of CRM Lead.
	column: the column's title as it is in the file.
	"""
	return import_notes.add_import_notes(data_import, column)
