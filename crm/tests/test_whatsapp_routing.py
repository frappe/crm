import frappe

from crm.api.whatsapp_conversation import move
from crm.integrations.phone_lookup import find_lead_or_deal_from_number
from crm.tests.test_whatsapp_conversation import WhatsAppConversationCase


class TestReplyRouting(WhatsAppConversationCase):
	"""A reply goes to the lead or deal that holds the conversation, never to a Contact."""

	def _reference(self, message) -> tuple[str, str] | None:
		if not message.reference_docname:
			return None
		return message.reference_doctype, message.reference_docname

	def test_contact_only_match_is_not_the_reference(self):
		contact = self._contact()

		message = self._receive()

		self.assertIsNone(self._reference(message))
		self.assertEqual(self._links(), {("Contact", contact)})

	def test_contact_only_match_gets_a_new_lead_when_the_account_creates_them(self):
		self._quick_create_leads()
		contact = self._contact()

		message = self._receive()

		self.assertEqual(message.reference_doctype, "CRM Lead")
		self.assertEqual(frappe.db.get_value("CRM Lead", message.reference_docname, "mobile_no"), self.number)
		self.assertEqual(self._links(), {("CRM Lead", message.reference_docname), ("Contact", contact)})

	def test_reply_goes_to_the_holding_deal_of_a_contact_primary_on_two(self):
		contact = self._contact()
		deals = {self._deal(contact), self._deal(contact)}
		ranked_first, _ = find_lead_or_deal_from_number(self.number)
		(other,) = deals - {ranked_first}
		self._legacy_link("CRM Deal", other)

		message = self._receive()

		self.assertEqual(self._reference(message), ("CRM Deal", other))

	def test_reply_follows_a_move_over_the_number_lookup(self):
		self._deal(self._contact())
		lead = self._lead()
		move(self.profile, "CRM Lead", lead)

		message = self._receive()

		self.assertEqual(self._reference(message), ("CRM Lead", lead))

	def test_holder_that_was_deleted_is_replaced_by_the_lookup(self):
		gone = self._lead("Gone")
		self._legacy_link("CRM Lead", gone)
		frappe.db.delete("CRM Lead", gone)
		lead = self._lead(mobile_no=self.number)

		message = self._receive()

		self.assertEqual(self._reference(message), ("CRM Lead", lead))
		self.assertEqual(self._held(), {("CRM Lead", lead)})

	def test_new_sender_with_an_open_lead_is_held_by_it(self):
		lead = self._lead(mobile_no=self.number)

		message = self._receive()

		self.assertEqual(self._reference(message), ("CRM Lead", lead))
		self.assertEqual(self._held(), {("CRM Lead", lead)})

	def test_held_conversation_keeps_its_holder_and_gains_contacts(self):
		contact = self._contact()
		self._deal(contact)
		lead = self._lead(mobile_no=self.number)
		self._legacy_link("CRM Lead", lead)

		self._receive()

		self.assertEqual(self._links(), {("CRM Lead", lead), ("Contact", contact)})

	def test_another_apps_account_is_untouched(self):
		profile = self._profile(self._account("whatsapp"))
		self._lead(mobile_no=self.number)
		self._contact()

		message = self._receive(profile)

		self.assertIsNone(self._reference(message))
		self.assertEqual(self._links(profile), set())


class TestOutgoingRouting(WhatsAppConversationCase):
	def _send(self):
		return frappe.get_doc(
			{
				"doctype": "WA Message",
				"direction": "Outgoing",
				"whatsapp_account": self.account,
				"to": self.profile,
				"message": "Hello",
			}
		).insert(ignore_permissions=True)

	def test_message_without_a_reference_goes_to_the_holder(self):
		self._lead(mobile_no=self.number)
		lead = self._lead("Holder")
		self._legacy_link("CRM Lead", lead)

		message = self._send()

		self.assertEqual((message.reference_doctype, message.reference_docname), ("CRM Lead", lead))

	def test_message_never_creates_a_lead(self):
		self._quick_create_leads()
		self._contact()

		message = self._send()

		self.assertFalse(message.reference_docname)
		self.assertEqual(frappe.get_all("CRM Lead", filters={"mobile_no": self.number}), [])
