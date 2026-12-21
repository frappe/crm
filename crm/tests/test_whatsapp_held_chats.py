from contextlib import contextmanager

import frappe
from werkzeug.test import EnvironBuilder
from werkzeug.wrappers import Request

from crm.api.integrations.whatsapp import get_held_chats
from crm.api.whatsapp_conversation import ConversationHeldError, holder, release
from crm.tests.test_whatsapp_conversation import WhatsAppConversationCase

SEND_MESSAGE = "whatsapp.whatsapp.api.messages.send_message"


class TestHeldChats(WhatsAppConversationCase):
	"""A record's replies go only to the chats it holds, not to a chat whose old messages it shows."""

	def test_lists_the_chats_the_record_holds(self):
		lead = self._lead("Asha", self.number)
		self._hold(self.profile, "CRM Lead", lead)

		self.assertEqual(
			get_held_chats("CRM Lead", lead), [{"name": self.profile, "phone_number": self.number}]
		)

	def test_a_deal_holds_the_chat_of_each_contact_that_wrote(self):
		second = f"{self.number[:-1]}0" if self.number[-1] != "0" else f"{self.number[:-1]}1"
		deal = self._deal(self._contact(), self._contact(second))
		other = self._profile(self.account, second)
		self._hold(self.profile, "CRM Deal", deal)
		self._hold(other, "CRM Deal", deal)

		chats = {chat["name"] for chat in get_held_chats("CRM Deal", deal)}

		self.assertEqual(chats, {self.profile, other})

	def test_leaves_out_a_chat_that_moved_or_was_let_go(self):
		lead, other_lead = self._lead("Asha", self.number), self._lead("Ravi")
		self._hold(self.profile, "CRM Lead", lead, messages=2)
		self._hold(self.profile, "CRM Lead", other_lead)
		self.assertEqual(get_held_chats("CRM Lead", lead), [])

		released = self._profile(self._account("crm"))
		self._hold(released, "CRM Lead", lead)
		release(released, "CRM Lead", lead)
		self.assertEqual(get_held_chats("CRM Lead", lead), [])

	def test_leaves_out_another_apps_chat(self):
		lead = self._lead("Asha", self.number)
		foreign = self._profile(self._account("whatsapp"))
		self._legacy_link("CRM Lead", lead, foreign)

		self.assertEqual(get_held_chats("CRM Lead", lead), [])

	def test_needs_read_on_the_record(self):
		lead = self._lead("Asha", self.number)
		frappe.db.set_value("CRM Lead", lead, "lead_owner", "Administrator")
		frappe.set_user(self._sales_user())

		self.assertRaises(frappe.PermissionError, get_held_chats, "CRM Lead", lead)

	def test_only_a_lead_or_deal(self):
		self.assertRaises(frappe.ValidationError, get_held_chats, "Contact", self._contact())


class TestSplitSend(WhatsAppConversationCase):
	"""A composer send filed under a record whose chat another record holds is refused; a
	background send keeps filing as before."""

	def setUp(self):
		super().setUp()
		self.lead = self._lead("Asha")
		self.holder_lead = self._lead("Ravi", self.number)
		self._hold(self.profile, "CRM Lead", self.holder_lead)

	def _send(self, docname: str):
		return frappe.get_doc(
			{
				"doctype": "WA Message",
				"direction": "Outgoing",
				"whatsapp_account": self.account,
				"to": self.profile,
				"message": "Hello",
				"reference_doctype": "CRM Lead",
				"reference_docname": docname,
			}
		).insert(ignore_permissions=True)

	@contextmanager
	def _request(self, path: str):
		frappe.local.request = Request(EnvironBuilder(path=path).get_environ())
		try:
			yield
		finally:
			del frappe.local.request

	def test_composer_send_from_a_record_without_the_chat_is_refused(self):
		for path in (f"/api/method/{SEND_MESSAGE}", f"/api/v2/method/{SEND_MESSAGE}"):
			with self._request(path), self.assertRaises(ConversationHeldError):
				self._send(self.lead)

		self.assertFalse(frappe.db.exists("WA Message", {"reference_docname": self.lead}))
		self.assertEqual(holder(self.profile), ("CRM Lead", self.holder_lead))

	def test_composer_send_from_the_holder_goes_through(self):
		with self._request(f"/api/method/{SEND_MESSAGE}"):
			message = self._send(self.holder_lead)

		self.assertEqual(message.reference_docname, self.holder_lead)

	def test_background_send_files_as_before(self):
		message = self._send(self.lead)

		self.assertEqual(message.reference_docname, self.lead)
		self.assertEqual(holder(self.profile), ("CRM Lead", self.holder_lead))

	def test_another_endpoint_files_as_before(self):
		with self._request("/api/method/crm.api.some_script"):
			message = self._send(self.lead)

		self.assertEqual(message.reference_docname, self.lead)
