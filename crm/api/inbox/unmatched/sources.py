import frappe
from frappe.query_builder import Order

from crm.api.inbox.unmatched.senders import (
	Audience,
	SenderMessage,
	equals_ignoring_case,
	from_call,
	from_email,
	from_whatsapp,
	get_email_accounts,
	get_phone_key,
	is_email_sender,
	is_manager,
)
from crm.api.inbox.writers import MISSED_CALL_STATUSES, RECORD_DOCTYPES
from crm.utils import phone_search_digits

EMAIL_FIELDS = (
	"name",
	"communication_type",
	"sent_or_received",
	"reference_doctype",
	"reference_name",
	"email_account",
	"sender",
	"sender_full_name",
	"subject",
	"communication_date",
	"creation",
)
WHATSAPP_FIELDS = ("name", "direction", "reaction", "reference_docname", "to", "message", "creation")
CALL_FIELDS = ("name", "type", "status", "from", "receiver", "start_time", "creation")


class UnlinkedMessages:
	"""Inbound messages on no lead or deal, optionally from one sender and as one user may see them.

	Emails on the user's email accounts; WhatsApp only for managers; calls the user received, or those
	a manager may read. Without a user there is no such limit, as the writers need. An email sender
	has only emails, a phone sender only WhatsApp messages and calls. With a sender there is no date
	limit: linking moves all of the sender's history. With an email account, only that account's emails.
	"""

	def __init__(
		self,
		sender: str | None = None,
		user: str | None = None,
		since=None,
		email_account: str | None = None,
	):
		self.sender = sender
		self.user = user
		self.since = since
		self.email_account = email_account

	def get_all(self) -> list[SenderMessage]:
		"""Each message as an Unmatched row source, oldest first."""
		audience = Audience()
		messages = [
			*(from_email(row, audience=audience) for row in self.get_emails()),
			*self.get_whatsapp_messages(audience),
			*(from_call(row, audience=audience) for row in self.get_calls()),
		]
		return sorted((one for one in messages if one), key=lambda one: one.message.at)

	def has_channel(self, is_email: bool) -> bool:
		return not self.sender or is_email_sender(self.sender) == is_email

	def get_emails(self, fields=EMAIL_FIELDS, limit: int | None = None) -> list[dict]:
		if not self.has_channel(is_email=True):
			return []
		accounts = self.get_email_accounts()
		if accounts == []:
			return []
		table = frappe.qb.DocType("Communication")
		# (reference_doctype, reference_name, communication_date) is indexed: no reference is its prefix
		query = (
			frappe.qb.from_(table)
			.select(*(table[field] for field in fields))
			.where(table.reference_doctype.isnull() & table.reference_name.isnull())
			.where(table.communication_type == "Communication")
			.where(table.sent_or_received == "Received")
			.orderby(table.communication_date, order=Order.desc)
		)
		if self.since:
			query = query.where(table.communication_date >= self.since)
		if self.sender:
			query = query.where(equals_ignoring_case(table.sender, self.sender))
		if accounts is not None:
			query = query.where(table.email_account.isin(accounts))
		if limit:
			query = query.limit(limit)
		return query.run(as_dict=True)

	def get_email_accounts(self) -> list[str] | None:
		"""The accounts to read, or None for every account."""
		accounts = get_email_accounts(self.user) if self.user else None
		if not self.email_account:
			return accounts
		return [self.email_account] if accounts is None or self.email_account in accounts else []

	def get_whatsapp_rows(self, fields=WHATSAPP_FIELDS, limit: int | None = None) -> list[dict]:
		if not self.can_see_whatsapp():
			return []
		filters = {
			"direction": "Incoming",
			# NULL only: a removed reaction stores ""
			"reaction": None,
			"reference_docname": ("is", "not set"),
			"whatsapp_account": ("in", get_crm_whatsapp_accounts() or [""]),
		}
		if self.since:
			filters["creation"] = (">=", self.since)
		if self.sender:
			filters["to"] = ("in", get_profiles(self.sender) or [""])
		return frappe.get_all(
			"WA Message", filters=filters, fields=list(fields), order_by="creation desc", limit=limit
		)

	def get_whatsapp_messages(self, audience: Audience) -> list[SenderMessage]:
		rows = self.get_whatsapp_rows()
		profiles = get_profile_details({row.to for row in rows})
		messages = []
		for row in rows:
			profile = profiles.get(row.to) or {}
			number, name = profile.get("phone_number"), profile.get("profile_name")
			messages.append(from_whatsapp(row, number, name, audience=audience))
		return messages

	def get_calls(self, fields=CALL_FIELDS, limit: int | None = None) -> list[dict]:
		if not self.has_channel(is_email=False) or not frappe.db.table_exists("CRM Call Log"):
			return []
		filters = {
			"type": "Incoming",
			"status": ("in", MISSED_CALL_STATUSES),
			"reference_docname": ("is", "not set"),
		}
		if self.since:
			filters["creation"] = (">=", self.since)
		if self.sender:
			filters["from"] = ("like", f"%{phone_search_digits(self.sender)}%")
		if self.user and not is_manager(self.user):
			filters["receiver"] = self.user
		# the number is checked here, in its normal form
		fields = list(dict.fromkeys((*fields, "from")))
		# a user reads calls through CRM's call permissions (hierarchy included)
		rows = frappe.get_list(
			"CRM Call Log",
			filters=filters,
			fields=fields,
			order_by="creation desc",
			limit=limit,
			user=self.user,
			ignore_permissions=not self.user,
		)
		linked = get_linked_calls([row.name for row in rows])
		return [
			row
			for row in rows
			if row.name not in linked and (not self.sender or get_phone_key(row.get("from")) == self.sender)
		]

	def can_see_whatsapp(self) -> bool:
		if not self.has_channel(is_email=False) or not frappe.db.table_exists("WA Message"):
			return False
		return not self.user or is_manager(self.user)


def get_linked_calls(names: list[str]) -> set[str]:
	"""The calls that telephony linked to a lead or deal through their links table."""
	if not names:
		return set()
	return set(
		frappe.get_all(
			"Dynamic Link",
			filters={
				"parenttype": "CRM Call Log",
				"parent": ("in", names),
				"link_doctype": ("in", RECORD_DOCTYPES),
			},
			pluck="parent",
		)
	)


def get_crm_whatsapp_accounts() -> list[str]:
	"""Another app's WhatsApp number is that app's business."""
	return frappe.get_all("WA Account", filters={"app": "crm"}, pluck="name")


def get_profiles(sender: str) -> list[str]:
	"""The WhatsApp conversations (WA Profile) with this number."""
	digits = phone_search_digits(sender)
	profiles = frappe.get_all(
		"WA Profile", filters={"phone_number": ("like", f"%{digits}%")}, fields=["name", "phone_number"]
	)
	return [profile.name for profile in profiles if get_phone_key(profile.phone_number) == sender]


def get_profile_details(names: set[str]) -> dict[str, dict]:
	if not names:
		return {}
	profiles = frappe.get_all(
		"WA Profile", filters={"name": ("in", list(names))}, fields=["name", "phone_number", "profile_name"]
	)
	return {profile.name: profile for profile in profiles}
