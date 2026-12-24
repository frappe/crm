from unittest.mock import patch

import frappe

from crm.api import get_unsubscribed_emails
from crm.tests import CRMTestCase


class TestOptOutAccess(CRMTestCase):
	def setUp(self):
		self.addCleanup(frappe.set_user, frappe.session.user)
		frappe.set_user("crm.user1@example.com")

	def test_sales_role_and_crm_record_required(self):
		with self.assertRaises(frappe.PermissionError):
			get_unsubscribed_emails([], "System Settings", "System Settings")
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

	def test_email_permission_required_outside_the_pipeline(self):
		frappe.set_user("Administrator")
		note = frappe.get_doc(doctype="FCRM Note", title="Opt-out").insert()
		frappe.set_user("crm.user1@example.com")
		with patch("frappe.has_permission", side_effect=frappe.PermissionError) as has_permission:
			with self.assertRaises(frappe.PermissionError):
				get_unsubscribed_emails(["check@example.com"], "FCRM Note", note.name)
		has_permission.assert_called_once_with("FCRM Note", "email", note.name, throw=True)
