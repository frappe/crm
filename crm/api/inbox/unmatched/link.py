import frappe
from frappe import _

from crm.api.inbox.unmatched import rows
from crm.api.inbox.unmatched.senders import get_phone_key
from crm.api.inbox.unmatched.sources import UnlinkedMessages
from crm.api.inbox.writers import ITEM, RECORD_DOCTYPES

MAX_ROWS = 100


class SenderLink:
	"""Move a sender's unlinked messages onto a lead or deal: by default those the user can see."""

	def __init__(
		self,
		sender: str,
		sender_name: str | None,
		doctype: str,
		docname: str,
		messages: UnlinkedMessages | None = None,
	):
		self.sender = sender
		self.sender_name = sender_name
		self.doctype = doctype
		self.docname = docname
		self.messages = messages or UnlinkedMessages(sender, user=frappe.session.user)
		self.is_email = "@" in sender

	def move(self) -> int:
		moved = self.move_emails() + self.move_whatsapp_messages() + self.move_calls()
		rows.rebuild(self.sender)
		return moved

	def move_emails(self) -> int:
		# circular: crm.utils imports crm.api
		from crm.utils import on_communication_update

		names = [row.name for row in self.messages.get_emails(fields=("name",))]
		if names:
			values = {"reference_doctype": self.doctype, "reference_name": self.docname}
			frappe.db.set_value("Communication", {"name": ("in", names)}, values)
			# the latest one puts the record in its holders' Inbox, as a new email would
			on_communication_update(frappe.get_doc("Communication", names[0]))
		return len(names)

	def move_whatsapp_messages(self) -> int:
		from crm.api.whatsapp import record_interaction, update_reference_modified

		names = [row.name for row in self.messages.get_whatsapp_rows(fields=("name",))]
		if names:
			values = {"reference_doctype": self.doctype, "reference_docname": self.docname}
			frappe.db.set_value("WA Message", {"name": ("in", names)}, values)
			latest = frappe.get_doc("WA Message", names[0])
			update_reference_modified(latest)
			record_interaction(latest)
			self.take_whatsapp_chats(names)
		return len(names)

	def take_whatsapp_chats(self, names: list[str]) -> None:
		"""The sender's next replies follow to the record, even when its number is not added there."""
		from crm.api.whatsapp_conversation import holder, move

		for profile in set(frappe.get_all("WA Message", filters={"name": ("in", names)}, pluck="to")):
			if not holder(profile):
				move(profile, self.doctype, self.docname)

	def move_calls(self) -> int:
		calls = self.messages.get_calls(fields=("name",))
		for row in calls:
			call = frappe.get_doc("CRM Call Log", row.name)
			call.reference_doctype, call.reference_docname = self.doctype, self.docname
			call.link_with_reference_doc(self.doctype, self.docname)
			call.flags.skip_unmatched_rebuild = True
			call.save(ignore_permissions=True)
		return len(calls)

	def add_to_record(self) -> bool:
		"""Put the address or number on the record, so its next messages match by themselves."""
		if self.doctype == "CRM Lead":
			return self.add_to_lead()
		contact = frappe.db.get_value("CRM Contacts", {"parent": self.docname, "is_primary": 1}, "contact")
		if contact:
			return add_to_contact(contact, self.sender, self.is_email)
		self.add_primary_contact()
		return True

	def add_to_lead(self) -> bool:
		lead = frappe.get_doc("CRM Lead", self.docname)
		fields = ("email",) if self.is_email else ("mobile_no", "phone")
		if any(is_same(lead.get(field), self.sender, self.is_email) for field in fields):
			return False
		empty = next((field for field in fields if not lead.get(field)), None)
		if not empty:
			return False
		lead.set(empty, self.sender)
		lead.save()
		return True

	def add_primary_contact(self):
		# circular: crm.api.deal imports this package through crm.api.inbox
		from crm.api.deal.creation import create_contact

		first_name, _space, last_name = (self.sender_name or "").partition(" ")
		values = {"first_name": first_name or self.sender, "last_name": last_name}
		values["email" if self.is_email else "mobile_no"] = self.sender
		deal = frappe.get_doc("CRM Deal", self.docname)
		deal.append("contacts", {"contact": create_contact(values), "is_primary": 1})
		deal.save()


def link(names: list[str], doctype: str, docname: str, add_to_record: bool = True) -> dict:
	if not names or len(names) > MAX_ROWS:
		frappe.throw(_("Pass between 1 and {0} items").format(MAX_ROWS))
	if doctype not in RECORD_DOCTYPES:
		frappe.throw(_("Link to a lead or a deal"))
	frappe.has_permission(doctype, "write", docname, throw=True)
	senders = {row.sender: row.sender_name for row in get_own_rows(names)}
	moved = added = 0
	for sender, sender_name in senders.items():
		sender_link = SenderLink(sender, sender_name, doctype, docname)
		moved += sender_link.move()
		if add_to_record:
			added += sender_link.add_to_record()
	return {"moved": moved, "added_to_record": added}


def discard(names: list[str]):
	if not names or len(names) > MAX_ROWS:
		frappe.throw(_("Pass between 1 and {0} items").format(MAX_ROWS))
	rows.discard([row.name for row in get_own_rows(names)])


def get_own_rows(names: list[str]) -> list:
	"""The session user's own Unmatched rows; any other name is an error."""
	found = frappe.get_all(
		ITEM,
		filters={"name": ("in", names)},
		fields=["name", "user", "sender", "sender_name", "reference_name"],
	)
	missing = set(names) - {row.name for row in found}
	if missing:
		raise frappe.DoesNotExistError(_("Inbox items not found: {0}").format(", ".join(sorted(missing))))
	for row in found:
		if row.user != frappe.session.user or row.reference_name or not row.sender:
			raise frappe.PermissionError(_("{0} is not one of your Unmatched items").format(row.name))
	return found


def add_to_contact(contact: str, sender: str, is_email: bool) -> bool:
	contact = frappe.get_doc("Contact", contact)
	if is_email:
		if any(is_same(row.email_id, sender, True) for row in contact.email_ids):
			return False
		contact.append("email_ids", {"email_id": sender})
	else:
		if any(is_same(row.phone, sender, False) for row in contact.phone_nos):
			return False
		contact.append("phone_nos", {"phone": sender})
	contact.save(ignore_permissions=True)
	return True


def is_same(value: str | None, sender: str, is_email: bool) -> bool:
	if not value:
		return False
	return value.strip().lower() == sender if is_email else get_phone_key(value) == sender
