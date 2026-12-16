import frappe
from frappe.desk.form.activity import EMAIL_PAGE_SIZE, get_more_email_activities
from frappe.tests import IntegrationTestCase
from frappe.utils import add_to_date, now_datetime

from crm.api import record
from crm.tests.test_lead_deal_activities import create_deal, create_lead


class TestLentEmailPaging(IntegrationTestCase):
	"""Every email of a lead or deal is reachable from crm.api.record.get_activities, a deal's lead's too."""

	def test_a_record_with_more_than_a_page_of_emails_reaches_all_of_them(self):
		lead = create_lead()
		add_emails(lead, EMAIL_PAGE_SIZE + 5)

		timeline = record.get_activities("CRM Lead", lead.name)
		first = [row for row in timeline["activities"] if row["type"] == "email"]
		older = get_more_email_activities("CRM Lead", lead.name, start=len(first))

		self.assertTrue(timeline["has_more_emails"])
		self.assertEqual(len(first) + len(older["activities"]), EMAIL_PAGE_SIZE + 5)
		self.assertFalse(older["has_more_emails"])

	def test_a_deal_names_its_lead_when_the_lead_has_older_emails(self):
		lead = create_lead()
		add_emails(lead, EMAIL_PAGE_SIZE + 5)
		deal = create_deal(lead)

		timeline = record.get_activities("CRM Deal", deal.name)
		lent = [row for row in timeline["activities"] if row["type"] == "email" and row.get("from_record")]
		older = get_more_email_activities("CRM Lead", lead.name, start=len(lent))

		self.assertEqual(timeline["more_emails_from"], [{"doctype": "CRM Lead", "name": lead.name}])
		self.assertEqual(len(lent) + len(older["activities"]), EMAIL_PAGE_SIZE + 5)

	def test_a_deal_names_no_lead_whose_emails_all_lent(self):
		for count in (3, EMAIL_PAGE_SIZE):
			lead = create_lead()
			add_emails(lead, count)
			deal = create_deal(lead)

			timeline = record.get_activities("CRM Deal", deal.name)

			self.assertEqual(timeline["more_emails_from"], [])

	def test_a_record_lending_nothing_names_no_one(self):
		lead = create_lead()
		add_emails(lead, EMAIL_PAGE_SIZE + 1)

		self.assertEqual(record.get_activities("CRM Lead", lead.name)["more_emails_from"], [])


def add_emails(doc, count):
	start = add_to_date(now_datetime(), days=-30)
	for i in range(count):
		frappe.get_doc(
			doctype="Communication",
			communication_type="Communication",
			communication_medium="Email",
			sent_or_received="Received",
			subject=f"Email {i}",
			content=f"Email {i}",
			sender="buyer@example.com",
			reference_doctype=doc.doctype,
			reference_name=doc.name,
			communication_date=add_to_date(start, hours=i),
		).insert(ignore_permissions=True)
