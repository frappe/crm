import random

import frappe

from crm.api.whatsapp import WhatsAppChatMoveError, WhatsAppRecipientChangeError
from crm.api.whatsapp_conversation import holder, move
from crm.fcrm.doctype.crm_deal.crm_deal import add_contact, remove_contact, set_primary_contact
from crm.fcrm.doctype.crm_lead.crm_lead import convert_to_deal as convert
from crm.tests import confirmed
from crm.tests.test_whatsapp_conversation import WhatsAppConversationCase


class TestNumberChange(WhatsAppConversationCase):
	"""A lead or deal that moves to a number takes its chat, and lets go of the old number's chat."""

	def setUp(self):
		super().setUp()
		self.other_number = f"+9198764{random.randint(10000, 99999)}"
		self.other_profile = self._profile(self.account, self.other_number)

	def test_adding_a_contact_whose_chat_is_on_a_lead_asks_then_moves_it(self):
		lead = self._lead("Asha Holder", self.number)
		self._hold(self.profile, "CRM Lead", lead, messages=2)
		contact, deal = self._contact(), self._deal()

		with self.assertRaisesRegex(WhatsAppRecipientChangeError, "Asha Holder"):
			add_contact(deal, contact)
		frappe.clear_document_cache("CRM Deal", deal)
		with confirmed():
			add_contact(deal, contact)

		self.assertEqual(holder(self.profile), ("CRM Deal", deal))

	def test_setting_a_primary_contact_whose_chat_is_on_another_deal_asks_then_moves_it(self):
		contact = self._contact()
		other_deal = self._deal(contact)
		self._hold(self.profile, "CRM Deal", other_deal)
		deal = self._deal(self._contact(self.other_number), contact)

		with self.assertRaises(WhatsAppRecipientChangeError):
			set_primary_contact(deal, contact)
		frappe.clear_document_cache("CRM Deal", deal)
		with confirmed():
			set_primary_contact(deal, contact)

		self.assertEqual(holder(self.profile), ("CRM Deal", deal))

	def test_removed_contacts_replies_no_longer_land_on_the_deal(self):
		contact = self._contact()
		deal = self._deal(contact)
		self._hold(self.profile, "CRM Deal", deal, messages=1)

		with confirmed():
			remove_contact(deal, contact)

		self.assertIsNone(holder(self.profile))
		self.assertNotEqual(self._receive().reference_docname, deal)

	def test_contact_number_change_asks_once_for_both_chats(self):
		contact = self._contact()
		deal = self._deal(contact)
		self._hold(self.profile, "CRM Deal", deal, messages=3)
		other_lead = self._lead("Ravi Holder", self.other_number)
		self._hold(self.other_profile, "CRM Lead", other_lead, messages=12)

		with self.assertRaises(WhatsAppRecipientChangeError) as refused:
			self._change_contact_number(contact, self.other_number)
		with confirmed():
			self._change_contact_number(contact, self.other_number)

		message = str(refused.exception)
		self.assertIn("Its 3 messages stay here.", message)
		self.assertIn(">Ravi Holder</a> (12 messages)", message)
		self.assertIn("#whatsapp", message)
		self.assertIsNone(holder(self.profile))
		self.assertEqual(holder(self.other_profile), ("CRM Deal", deal))

	def test_move_has_its_own_title(self):
		self._hold(self.profile, "CRM Lead", self._lead("Asha Holder", self.number))
		lead = frappe.get_doc("CRM Lead", self._lead("Ravi"))
		lead.mobile_no = self.number

		self.assertRaises(WhatsAppChatMoveError, lead.save)

		self.assertEqual(frappe.message_log[-1].get("title"), "Move WhatsApp chat?")

	def test_change_that_takes_no_chat_is_not_a_move(self):
		lead = frappe.get_doc("CRM Lead", self._lead("Asha", self.number))
		self._hold(self.profile, "CRM Lead", lead.name, messages=1)
		lead.mobile_no = None

		with self.assertRaises(WhatsAppRecipientChangeError) as refused:
			lead.save()

		self.assertNotIsInstance(refused.exception, WhatsAppChatMoveError)

	def test_lead_given_a_number_whose_chat_is_on_another_lead_takes_it(self):
		self._hold(self.profile, "CRM Lead", self._lead("Asha Holder", self.number))
		lead = frappe.get_doc("CRM Lead", self._lead("Ravi"))
		lead.mobile_no = self.number

		self.assertRaises(WhatsAppRecipientChangeError, lead.save)
		lead.reload()
		lead.mobile_no = self.number
		with confirmed():
			lead.save()

		self.assertEqual(holder(self.profile), ("CRM Lead", lead.name))

	def test_chat_on_a_record_the_user_cannot_open_stays_there(self):
		other_deal = self._deal(self._contact())
		frappe.db.set_value("CRM Deal", other_deal, "deal_owner", "Administrator")
		self._hold(self.profile, "CRM Deal", other_deal)
		user = self._sales_user()
		lead = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Ravi", "lead_owner": user}).insert()
		frappe.set_user(user)
		self.assertFalse(frappe.has_permission("CRM Deal", "read", other_deal))

		lead.reload()
		lead.mobile_no = self.number
		lead.save()

		self.assertEqual(holder(self.profile), ("CRM Deal", other_deal))
		self.assertTrue(any("cannot open" in str(log.get("message")) for log in frappe.message_log))

	def test_unattended_change_releases_the_old_chat_but_takes_nothing(self):
		lead = self._lead("Asha", self.number)
		self._hold(self.profile, "CRM Lead", lead, messages=2)
		other_lead = self._lead("Ravi Holder", self.other_number)
		self._hold(self.other_profile, "CRM Lead", other_lead)
		doc = frappe.get_doc("CRM Lead", lead)
		doc.mobile_no = self.other_number
		frappe.flags.in_import = True
		self.addCleanup(setattr, frappe.flags, "in_import", False)

		doc.save()

		self.assertIsNone(holder(self.profile))
		self.assertEqual(holder(self.other_profile), ("CRM Lead", other_lead))

	def test_change_in_a_background_job_neither_asks_nor_takes(self):
		lead = self._lead("Asha", self.number)
		self._hold(self.profile, "CRM Lead", lead, messages=2)
		other_lead = self._lead("Ravi Holder", self.other_number)
		self._hold(self.other_profile, "CRM Lead", other_lead)
		doc = frappe.get_doc("CRM Lead", lead)
		doc.mobile_no = self.other_number
		frappe.local.job = frappe._dict(job_name="automation")
		self.addCleanup(delattr, frappe.local, "job")

		doc.save()

		self.assertIsNone(holder(self.profile))
		self.assertEqual(holder(self.other_profile), ("CRM Lead", other_lead))

	def test_new_record_does_not_take_a_chat(self):
		other_lead = self._lead("Asha Holder", self.number)
		self._hold(self.profile, "CRM Lead", other_lead)

		self._lead("Ravi", self.number)

		self.assertEqual(holder(self.profile), ("CRM Lead", other_lead))

	def test_lead_conversion_moves_the_chat_to_the_deal(self):
		lead = self._lead("Asha", self.number)
		self._hold(self.profile, "CRM Lead", lead)

		deal = convert(lead)

		self.assertEqual(holder(self.profile), ("CRM Deal", deal))

	def _change_contact_number(self, contact: str, number: str) -> None:
		doc = frappe.get_doc("Contact", contact)
		doc.phone_nos[0].phone = number
		doc.save()
