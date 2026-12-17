import frappe

from crm.api import get_unsubscribed_emails
from crm.tests import CRMTestCase


class TestOptOutAccess(CRMTestCase):
	def setUp(self):
		self.addCleanup(frappe.set_user, frappe.session.user)
		frappe.set_user("crm.user1@example.com")

	def test_sales_role_and_crm_record_required(self):
		with self.assertRaises(frappe.PermissionError):
			get_unsubscribed_emails([], "User", frappe.session.user)
		frappe.set_user("Guest")
		with self.assertRaises(frappe.PermissionError):
			get_unsubscribed_emails([], "CRM Lead", "lead")

	def test_record_access_required(self):
		lead = frappe.get_doc(doctype="CRM Lead", first_name="Test", lead_owner=frappe.session.user).insert()
		self.assertEqual(get_unsubscribed_emails(["check@example.com"], "CRM Lead", lead.name), [])
		with self.assertRaises(frappe.ValidationError):
			get_unsubscribed_emails(["check@example.com"] * 201, "CRM Lead", lead.name)
		frappe.set_user("crm.user2@example.com")
		with self.assertRaises(frappe.PermissionError):
			get_unsubscribed_emails(["check@example.com"], "CRM Lead", lead.name)
