from dataclasses import dataclass

import frappe
from frappe.query_builder.functions import Lower
from frappe.utils import get_datetime, parse_addr
from frappe.utils.user import get_users_with_role

from crm.api.inbox.writers import Message
from crm.utils import is_automated_email_sender, normalize_phone

CRM_ROLES = ("System Manager", "Sales Manager", "Sales User")
MANAGER_ROLES = ("System Manager", "Sales Manager")


@dataclass(frozen=True)
class SenderMessage:
	"""An inbound message that matches no lead or deal: who sent it, and who sees it in Unmatched."""

	sender: str
	sender_name: str | None
	message: Message
	users: tuple[str, ...]


def get_email_key(address: str | None) -> str:
	return (parse_addr(address or "")[1] or "").strip().lower()


def get_phone_key(number: str | None) -> str:
	return normalize_phone(number)


def equals_ignoring_case(column, value: str):
	"""MariaDB's collation already ignores case and keeps the column's index; Postgres needs Lower."""
	return Lower(column) == value if frappe.db.db_type == "postgres" else column == value


def is_email_sender(sender: str) -> bool:
	"""An Unmatched sender is an email address or a phone number, never both."""
	return "@" in sender


def from_email(
	doc, is_auto_submitted: bool = False, audience: "Audience | None" = None
) -> SenderMessage | None:
	"""A received email with no reference, unless it is machine mail or from one of our users."""
	if doc.communication_type != "Communication" or doc.sent_or_received != "Received":
		return None
	if doc.reference_doctype or doc.reference_name or not doc.email_account:
		return None
	audience = audience or Audience()
	sender = get_email_key(doc.sender)
	if not sender or is_auto_submitted or audience.is_filtered_email(sender):
		return None
	at = get_datetime(doc.communication_date or doc.creation)
	return SenderMessage(
		sender=sender,
		sender_name=doc.sender_full_name or None,
		message=Message("Email", "Communication", doc.name, at, doc.subject),
		users=audience.for_email_account(doc.email_account),
	)


def from_whatsapp(
	doc, phone_number: str | None, profile_name: str | None = None, audience: "Audience | None" = None
) -> SenderMessage | None:
	"""An incoming WhatsApp message with no reference: only Sales Managers see it."""
	if doc.direction != "Incoming" or doc.reaction is not None or doc.reference_docname:
		return None
	sender = get_phone_key(phone_number)
	if not sender:
		return None
	return SenderMessage(
		sender=sender,
		sender_name=profile_name or None,
		message=Message("WhatsApp", "WA Message", doc.name, get_datetime(doc.creation), doc.message),
		users=(audience or Audience()).managers,
	)


def from_call(call, audience: "Audience | None" = None) -> SenderMessage | None:
	"""A missed incoming call with no lead or deal: its receiver sees it, else the Sales Managers."""
	sender = get_phone_key(call.get("from"))
	if not sender:
		return None
	audience = audience or Audience()
	at = get_datetime(call.start_time or call.creation)
	receiver = call.receiver if call.receiver and audience.is_enabled(call.receiver) else None
	return SenderMessage(
		sender=sender,
		sender_name=None,
		message=Message("Call", "CRM Call Log", call.name, at),
		users=(receiver,) if receiver else audience.managers,
	)


class Audience:
	"""Who sees a message in Unmatched. Cached per instance, so one pass over many messages
	reads each email account, user and the Sales Manager list once."""

	def __init__(self):
		self.cache = {}

	def remember(self, key: tuple, compute):
		if key not in self.cache:
			self.cache[key] = compute()
		return self.cache[key]

	@property
	def managers(self) -> tuple[str, ...]:
		return self.remember(("managers",), lambda: tuple(get_users_with_role("Sales Manager")))

	def for_email_account(self, email_account: str) -> tuple[str, ...]:
		"""The account's CRM users; a shared account no CRM user is on goes to the Sales Managers."""
		return self.remember(
			("account", email_account), lambda: tuple(get_email_audience(email_account)) or self.managers
		)

	def is_enabled(self, user: str) -> bool:
		return self.remember(("enabled", user), lambda: bool(frappe.db.get_value("User", user, "enabled")))

	def is_filtered_email(self, address: str) -> bool:
		"""Bulk mail, no-reply senders and our own users' mail need no one to act on them."""
		return self.remember(
			("filtered", address), lambda: is_automated_email_sender(address) or is_system_user(address)
		)


def is_system_user(address: str) -> bool:
	return bool(frappe.db.exists("User", {"email": address, "enabled": 1, "user_type": "System User"}))


def is_manager(user: str) -> bool:
	return bool(set(MANAGER_ROLES) & set(frappe.get_roles(user)))


def get_email_audience(email_account: str) -> list[str]:
	"""Every enabled CRM user of the email account (`User Email`)."""
	users = frappe.get_all(
		"User Email", filters={"email_account": email_account, "parenttype": "User"}, pluck="parent"
	)
	if not users:
		return []
	enabled = frappe.get_all("User", filters={"name": ("in", users), "enabled": 1}, pluck="name")
	return sorted(
		set(
			frappe.get_all(
				"Has Role",
				filters={"parenttype": "User", "parent": ("in", enabled or [""]), "role": ("in", CRM_ROLES)},
				pluck="parent",
			)
		)
	)


def get_email_accounts(user: str) -> list[str]:
	"""The email accounts whose mail the user may see."""
	return frappe.get_all("User Email", filters={"parent": user, "parenttype": "User"}, pluck="email_account")
