"""A lead or deal whose mobile_no changes lets go of the old number's WhatsApp chats and,
once the user agrees, takes the new number's chats from the records that hold them."""

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import escape_html

from crm.api.integrations import ui as integrations_ui
from crm.api.whatsapp import (
	CONFIRM_PARAM,
	WhatsAppChatMoveError,
	WhatsAppRecipientChangeError,
	count_conversation,
)
from crm.api.whatsapp_conversation import (
	conversations_on,
	crm_conversations,
	holder,
	move,
	record_link,
	release,
)
from crm.utils import is_unattended, normalize_phone

FLAG = "whatsapp_number_change"


def check_number_change(doc: Document) -> None:
	"""Lead or Deal validate. A new record takes no chat: the user moves one to it later."""
	before = doc.get_doc_before_save()
	if doc.is_new() or not before:
		return
	doc.flags[FLAG] = NumberChange.agreed(doc.doctype, doc.name, before.mobile_no, doc.mobile_no)


def apply_number_change(doc: Document) -> None:
	"""Lead or Deal on_update: the save went through, so the chats follow the number."""
	if change := doc.flags.pop(FLAG, None):
		change.apply()


class NumberChange:
	@classmethod
	def agreed(
		cls, doctype: str, docname: str, old_number: str | None, new_number: str | None
	) -> "NumberChange | None":
		"""None when the number stays. Refused unless the user agreed to the chats it moves."""
		if normalize_phone(old_number) == normalize_phone(new_number):
			return None
		if not integrations_ui.is_whatsapp_installed():
			return None
		change = cls(doctype, docname, old_number, new_number)
		change.confirm()
		return change

	def __init__(self, doctype: str, docname: str, old_number: str | None, new_number: str | None):
		self.doctype, self.docname = doctype, docname
		self.old_number, self.new_number = old_number, new_number
		on_record = set(conversations_on(doctype, docname))
		self.release = [p for p in crm_conversations(old_number) if p in on_record] if old_number else []
		held_elsewhere = self._held_elsewhere(on_record) if new_number and not _cannot_ask() else {}
		self.take = {p: h for p, h in held_elsewhere.items() if frappe.has_permission(h[0], "read", h[1])}
		self.blocked = [p for p in held_elsewhere if p not in self.take]

	def confirm(self) -> None:
		if frappe.form_dict.get(CONFIRM_PARAM) or _cannot_ask():
			return
		warnings = [warning for warning in (self._release_warning(), *self._take_warnings()) if warning]
		if not warnings:
			return
		frappe.throw(
			" ".join(warnings),
			WhatsAppChatMoveError if self.take else WhatsAppRecipientChangeError,
			title=_("Move WhatsApp chat?") if self.take else _("Change WhatsApp recipient?"),
		)

	def apply(self) -> None:
		for profile in self.release:
			release(profile, self.doctype, self.docname)
		for profile in self.take:
			move(profile, self.doctype, self.docname)
		if self.blocked:
			frappe.msgprint(
				_("This number's WhatsApp chat is on a record you cannot open, so it stays there.")
			)

	def _held_elsewhere(self, on_record: set[str]) -> dict[str, tuple[str, str]]:
		holders = {p: holder(p) for p in crm_conversations(self.new_number) if p not in on_record}
		return {profile: held for profile, held in holders.items() if held}

	def _release_warning(self) -> str | None:
		count = count_conversation(self.doctype, self.docname, self.old_number) if self.old_number else 0
		if not count:
			return None
		warning = _("Replies from {0} will stop coming to this {1}. Its {2} stay here.").format(
			escape_html(self.old_number), self._record, _message_count(count)
		)
		if not self.new_number:
			return f"{warning} " + _("You won't be able to message them from this {0}.").format(self._record)
		if not self.take:
			return f"{warning} " + _("New messages will go to {0}.").format(escape_html(self.new_number))
		return warning

	def _take_warnings(self) -> list[str]:
		return [
			_(
				"The chat with this number is on {0} ({1}). It will move to this {2}, and new replies will come here."
			).format(
				record_link(*held),
				_message_count(frappe.db.count("WA Message", {"to": profile})),
				self._record,
			)
			for profile, held in self.take.items()
		]

	@property
	def _record(self) -> str:
		return _("deal") if self.doctype == "CRM Deal" else _("lead")


def _message_count(count: int) -> str:
	return _("1 message") if count == 1 else _("{0} messages").format(count)


def _cannot_ask() -> bool:
	"""Imports, migrations and background jobs (automations) have no one to confirm, so they
	never pull a chat off another record."""
	return is_unattended() or bool(getattr(frappe.local, "job", None))
