from unittest.mock import patch

import frappe

from crm.api.integrations.whatsapp import get_conversation_elsewhere, move_conversation_here
from crm.api.whatsapp_conversation import holder
from crm.tests.test_whatsapp_conversation import WhatsAppConversationCase


class TakeChatCase(WhatsAppConversationCase):
	"""A record's WhatsApp tab asks before it takes its number's chat from another record."""

	def _owned_lead(self, user: str) -> str:
		return (
			frappe.get_doc(
				{"doctype": "CRM Lead", "first_name": "Ravi", "mobile_no": self.number, "lead_owner": user}
			)
			.insert()
			.name
		)


class TestConversationElsewhere(TakeChatCase):
	def test_names_the_record_that_holds_the_chat(self):
		holder_lead = self._lead("Asha Holder", self.number)
		self._hold(self.profile, "CRM Lead", holder_lead, messages=3)
		lead = self._lead("Ravi", self.number)

		elsewhere = get_conversation_elsewhere("CRM Lead", lead)

		self.assertEqual(
			elsewhere,
			{
				"doctype": "CRM Lead",
				"name": holder_lead,
				"title": "Asha Holder",
				"count": 3,
				"readable": True,
			},
		)

	def test_picks_the_chat_with_the_newest_message(self):
		older_holder = self._lead("Asha Holder", self.number)
		self._hold(self.profile, "CRM Lead", older_holder, messages=1)
		newer_holder = self._lead("Ravi Holder", self.number)
		self._hold(self._profile(self._account("crm")), "CRM Lead", newer_holder, messages=1)
		frappe.db.sql("update `tabWA Message` set creation = '2020-01-01' where `to` = %s", self.profile)

		elsewhere = get_conversation_elsewhere("CRM Lead", self._lead("Ravi", self.number))

		self.assertEqual(elsewhere["name"], newer_holder)

	def test_hides_a_holder_the_user_cannot_open(self):
		holder_deal = self._deal(self._contact())
		frappe.db.set_value("CRM Deal", holder_deal, "deal_owner", "Administrator")
		self._hold(self.profile, "CRM Deal", holder_deal, messages=2)
		user = self._sales_user()
		lead = self._owned_lead(user)
		frappe.set_user(user)

		elsewhere = get_conversation_elsewhere("CRM Lead", lead)

		self.assertFalse(elsewhere["readable"])
		self.assertIsNone(elsewhere.get("name"))
		self.assertIsNone(elsewhere.get("title"))

	def test_nothing_when_the_record_holds_the_chat(self):
		lead = self._lead("Asha", self.number)
		self._hold(self.profile, "CRM Lead", lead)

		self.assertIsNone(get_conversation_elsewhere("CRM Lead", lead))

	def test_nothing_when_nobody_holds_the_chat_or_there_is_no_number(self):
		self.assertIsNone(get_conversation_elsewhere("CRM Lead", self._lead("Asha", self.number)))
		self.assertIsNone(get_conversation_elsewhere("CRM Lead", self._lead("Ravi")))

	def test_needs_read_on_the_record(self):
		lead = self._lead("Asha", self.number)
		frappe.set_user(self._sales_user())

		self.assertRaises(frappe.PermissionError, get_conversation_elsewhere, "CRM Lead", lead)


class TestMoveConversationHere(TakeChatCase):
	def test_moves_the_chat_and_replies_follow_it(self):
		self._hold(self.profile, "CRM Lead", self._lead("Asha Holder", self.number), messages=1)
		lead = self._lead("Ravi", self.number)

		move_conversation_here("CRM Lead", lead)

		self.assertEqual(holder(self.profile), ("CRM Lead", lead))
		self.assertIsNone(get_conversation_elsewhere("CRM Lead", lead))
		self.assertEqual(self._receive().reference_docname, lead)

	def test_needs_write_on_the_target(self):
		holder_lead = self._lead("Asha Holder", self.number)
		self._hold(self.profile, "CRM Lead", holder_lead)
		target = self._lead("Ravi", self.number)
		frappe.db.set_value("CRM Lead", target, "lead_owner", "Administrator")
		frappe.set_user(self._sales_user())

		self.assertRaises(frappe.PermissionError, move_conversation_here, "CRM Lead", target)

		frappe.set_user("Administrator")
		self.assertEqual(holder(self.profile), ("CRM Lead", holder_lead))

	def test_needs_read_on_the_holder(self):
		holder_deal = self._deal(self._contact())
		frappe.db.set_value("CRM Deal", holder_deal, "deal_owner", "Administrator")
		self._hold(self.profile, "CRM Deal", holder_deal)
		user = self._sales_user()
		lead = self._owned_lead(user)
		frappe.set_user(user)

		self.assertRaises(frappe.PermissionError, move_conversation_here, "CRM Lead", lead)

		frappe.set_user("Administrator")
		self.assertEqual(holder(self.profile), ("CRM Deal", holder_deal))

	def test_needs_a_whatsapp_role(self):
		self._hold(self.profile, "CRM Lead", self._lead("Asha Holder", self.number))
		lead = self._lead("Ravi", self.number)

		with patch("frappe.get_roles", return_value=["Guest"]):
			self.assertRaises(frappe.PermissionError, move_conversation_here, "CRM Lead", lead)
