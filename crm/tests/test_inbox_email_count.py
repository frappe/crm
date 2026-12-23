import json
from pathlib import Path

import frappe

from crm.api.inbox import get_item, get_items
from crm.api.inbox.items import thread_subject
from crm.tests import requires_whatsapp
from crm.tests.test_home import AGENT, MANAGER
from crm.tests.test_inbox_api import InboxApiTestCase
from crm.tests.test_interactions import at, make_communication, make_deal, make_lead, make_whatsapp_message
from crm.tests.test_reply_alerts import assign_to

# frontend/tests/unit/threadSubject.test.js checks threadSubject with the same cases
CASES = json.loads((Path(__file__).parent / "thread_subject_cases.json").read_text())


class TestThreadSubject(InboxApiTestCase):
	def test_the_same_rule_as_the_pane(self):
		for subject, thread in CASES:
			with self.subTest(subject=subject):
				self.assertEqual(thread_subject(subject), thread)


class TestEmailCount(InboxApiTestCase):
	def record(self, doctype="CRM Lead", lead=None) -> str:
		name = make_lead() if doctype == "CRM Lead" else make_deal(lead or make_lead())
		assign_to(doctype, name, AGENT)
		return name

	def emails(self, record: str, *subjects: str, doctype="CRM Lead", start=0):
		for minutes, subject in enumerate(subjects, start):
			make_communication(doctype, record, "Received", at(minutes), subject=subject)

	def count(self, record: str) -> int:
		frappe.set_user(AGENT)
		row = next(row for row in get_items() if row["reference_name"] == record)
		self.assertEqual(get_item(row["name"])["email_count"], row["email_count"])
		frappe.set_user("Administrator")
		return row["email_count"]

	def test_the_latest_emails_thread_only(self):
		lead = self.record()
		self.emails(lead, "Demo", "Pricing", "Demo", "RE: pricing", "Fwd: Pricing")
		self.assertEqual(self.count(lead), 3)

	def test_one_email(self):
		lead = self.record()
		self.emails(lead, "Pricing")
		self.assertEqual(self.count(lead), 1)

	def test_a_deal_takes_in_its_leads_emails(self):
		lead = self.record()
		self.emails(lead, "Pricing", "Demo")
		deal = self.record("CRM Deal", lead)
		self.emails(deal, "Re: Pricing", doctype="CRM Deal", start=5)
		self.assertEqual(self.count(deal), 2)

	def test_a_deal_leaves_out_a_lead_the_user_cannot_read(self):
		lead = make_lead()
		self.emails(lead, "Pricing", "Re: Pricing")
		deal = self.record("CRM Deal", lead)
		self.emails(deal, "Re: Pricing", doctype="CRM Deal", start=5)
		self.assertEqual(self.count(deal), 1)

	def test_every_holders_row_has_the_count(self):
		lead = self.record()
		assign_to("CRM Lead", lead, MANAGER)
		self.emails(lead, "Pricing", "Re: Pricing")
		rows = [row for row in get_items(scope="all") if row["reference_name"] == lead]
		self.assertEqual([row["email_count"] for row in rows], [2, 2])

	def test_like_wildcards_in_a_subject_match_only_themselves(self):
		lead = self.record()
		self.emails(lead, "50% off_now", "50X offYnow", "Re: 50% off_now")
		self.assertEqual(self.count(lead), 2)

	def test_prefixes_alone_are_one_thread(self):
		# an email with no subject takes its content's start as the subject
		lead = self.record()
		self.emails(lead, "Re:", "Pricing", "Re: Pricing: draft", "Fwd:")
		self.assertEqual(self.count(lead), 2)

	@requires_whatsapp
	def test_a_whatsapp_latest_message_counts_none(self):
		lead = self.record()
		self.emails(lead, "Pricing", "Re: Pricing")
		make_whatsapp_message(lead, "Incoming", at(10))
		self.assertEqual(self.count(lead), 0)
