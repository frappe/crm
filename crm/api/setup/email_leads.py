import frappe
from frappe import _
from frappe.query_builder.functions import Lower

from crm.api.inbox.unmatched.link import MAX_ROWS, SenderLink
from crm.api.inbox.unmatched.senders import Audience, from_email, get_email_key
from crm.api.inbox.unmatched.sources import UnlinkedMessages
from crm.utils import new_lead_from_sender

# the first sync reads 100 messages; this reads them all with room to spare
MAX_MESSAGES = 2000
ACCOUNT_FIELDS = (
	"name",
	"email_id",
	"enable_incoming",
	"enable_outgoing",
	"default_incoming",
	"default_outgoing",
	"create_lead_from_incoming_email",
)


def finish_email_setup(email_account: str) -> dict:
	"""Make the account the default for what it does, with new senders kept out of leads for now."""
	account = frappe.get_doc("Email Account", email_account)
	for kind in ("incoming", "outgoing"):
		if account.get(f"enable_{kind}"):
			account.set(f"default_{kind}", 1)
	account.create_lead_from_incoming_email = 0
	account.save()
	return get_account_fields(account)


def get_lead_candidates(email_account: str, limit: int) -> list[dict]:
	"""One row per sender of the account's mail on no lead or deal, latest first.

	Machine mail, the site's own users and senders that already have a lead are left out.
	"""
	# Email Account read is open to every Inbox User; the setup reads another's mail only with write
	frappe.has_permission("Email Account", "write", email_account, throw=True)
	candidates = {}
	audience = Audience()
	rows = UnlinkedMessages(email_account=email_account).get_emails(limit=MAX_MESSAGES)
	messages = (from_email(row, audience=audience) for row in rows)
	for message in (one for one in messages if one):
		candidate = candidates.setdefault(message.sender, new_candidate(message))
		candidate["messages"] += 1
		candidate["sender_name"] = candidate["sender_name"] or message.sender_name
	with_lead = get_senders_with_lead(list(candidates))
	return [row for sender, row in candidates.items() if sender not in with_lead][:limit]


def create_leads_from_senders(email_account: str, senders: list[str], turn_on: bool) -> dict:
	"""A lead per sender, with the sender's mail on this account moved onto it; then the account's
	new senders become leads when `turn_on`."""
	if len(senders) > MAX_ROWS:
		frappe.throw(_("Pass at most {0} senders").format(MAX_ROWS))
	account = frappe.get_doc("Email Account", email_account)
	account.check_permission("write")
	frappe.has_permission("CRM Lead", "create", throw=True)
	leads, skipped = [], []
	with_lead = get_senders_with_lead([get_email_key(sender) for sender in senders])
	for sender in dict.fromkeys(get_email_key(sender) for sender in senders):
		lead = None if sender in with_lead else create_lead(email_account, sender)
		if lead:
			leads.append({"name": lead.name, "email": lead.email, "lead_name": lead.lead_name})
		else:
			skipped.append(sender)
	account.create_lead_from_incoming_email = 1 if turn_on else 0
	account.save()
	return {
		"leads": leads,
		"skipped": skipped,
		"create_lead_from_incoming_email": bool(account.create_lead_from_incoming_email),
	}


def create_lead(email_account: str, sender: str):
	"""None when the account has no unlinked mail from the sender, or it is machine mail or a user."""
	if not sender or Audience().is_filtered_email(sender):
		return None
	messages = UnlinkedMessages(sender, email_account=email_account)
	latest = messages.get_emails(limit=1)
	if not latest:
		return None
	lead = new_lead_from_sender(sender, latest[0].sender_full_name)
	lead.insert()
	SenderLink(sender, latest[0].sender_full_name, "CRM Lead", lead.name, messages).move()
	return lead


def new_candidate(message) -> dict:
	"""Rows come newest first, so the first message seen is the latest."""
	return {
		"email": message.sender,
		"sender_name": message.sender_name,
		"subject": message.message.preview,
		"last_message_at": message.message.at,
		"messages": 0,
	}


def get_senders_with_lead(senders: list[str]) -> set[str]:
	"""The senders (lowercase keys) that a lead has as its email, whatever its case."""
	if not senders:
		return set()
	table = frappe.qb.DocType("CRM Lead")
	column = Lower(table.email) if frappe.db.db_type == "postgres" else table.email
	emails = frappe.qb.from_(table).select(table.email).where(column.isin(senders)).run(pluck=True)
	return {get_email_key(email) for email in emails}


def get_account_fields(account) -> dict:
	values = {field: account.get(field) for field in ACCOUNT_FIELDS}
	for field in ACCOUNT_FIELDS[2:]:
		values[field] = bool(values[field])
	return values
