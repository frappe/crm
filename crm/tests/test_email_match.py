import frappe

from crm.api.inbox.unmatched.senders import get_email_key
from crm.tests.test_inbox import ITEM
from crm.tests.test_inbox_unmatched import (
	AGENT,
	OUTSIDER,
	SENDER,
	UnmatchedTestCase,
	make_email_account,
	receive_email,
	rows,
)
from crm.tests.test_interactions import make_deal, make_lead


def make_lead_with_email(address=SENDER) -> str:
	lead = frappe.get_doc("CRM Lead", make_lead())
	lead.email = address
	lead.save(ignore_permissions=True)
	return lead.name


def make_deal_with_contact(address=SENDER) -> str:
	contact = frappe.get_doc(
		{"doctype": "Contact", "first_name": "Ana", "email_ids": [{"email_id": address, "is_primary": 1}]}
	).insert(ignore_permissions=True)
	deal = frappe.get_doc("CRM Deal", make_deal(make_lead()))
	deal.append("contacts", {"contact": contact.name, "is_primary": 1})
	deal.save(ignore_permissions=True)
	return deal.name


class TestEmailMatch(UnmatchedTestCase):
	def test_a_new_email_from_a_leads_address_goes_on_the_lead(self):
		lead = make_lead_with_email()
		email = receive_email(self.account, sender=SENDER.upper())
		self.assertEqual((email.reference_doctype, email.reference_name), ("CRM Lead", lead))
		self.assertEqual(rows(), [])
		self.assertTrue(frappe.db.exists(ITEM, {"reference_name": lead}))

	def test_a_deal_whose_contact_has_the_address_comes_before_a_lead_with_it(self):
		make_lead_with_email()
		deal = make_deal_with_contact()
		email = receive_email(self.account)
		self.assertEqual((email.reference_doctype, email.reference_name), ("CRM Deal", deal))

	def test_an_email_goes_on_the_record_that_the_mailbox_user_can_read(self):
		frappe.db.set_single_value("FCRM Settings", "enable_sales_hierarchy", 1)
		lead = make_lead_with_email()
		frappe.db.set_value("CRM Lead", lead, "lead_owner", AGENT)
		newer = make_lead_with_email()
		mailbox = make_email_account(AGENT)
		self.assertFalse(frappe.has_permission("CRM Lead", "read", newer, user=AGENT))
		self.assertEqual(receive_email(mailbox).reference_name, lead)

	def test_the_address_that_sent_the_email_is_matched(self):
		lead = make_lead_with_email()
		email = receive_email(self.account, sender="sales-list@acme.example", from_email=SENDER)
		self.assertEqual(email.reference_name, lead)

	def test_an_email_with_a_reference_keeps_it(self):
		make_lead_with_email()
		other = make_lead()
		email = receive_email(self.account, reference_doctype="CRM Lead", reference_name=other)
		self.assertEqual(email.reference_name, other)

	def test_an_unknown_address_stays_unmatched(self):
		make_lead_with_email("someone.else@acme.example")
		email = receive_email(self.account)
		self.assertFalse(email.reference_name)
		self.assertEqual({row.sender for row in rows()}, {get_email_key(SENDER)})

	def test_machine_mail_from_a_leads_address_stays_off_the_lead(self):
		make_lead_with_email("no-reply@acme.example")
		make_lead_with_email()
		self.assertFalse(receive_email(self.account, is_auto_submitted=True).reference_name)
		self.assertFalse(receive_email(self.account, sender="no-reply@acme.example").reference_name)

	def test_mail_of_an_account_no_crm_user_is_on_stays_off_the_lead(self):
		make_lead_with_email()
		personal = make_email_account(OUTSIDER)
		self.assertFalse(receive_email(personal).reference_name)

	def test_a_shared_account_that_makes_leads_is_a_crm_mailbox(self):
		lead = make_lead_with_email()
		shared = make_email_account()
		frappe.db.set_value("Email Account", shared, "create_lead_from_incoming_email", 1)
		self.assertEqual(receive_email(shared).reference_name, lead)
