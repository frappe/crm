from unittest.mock import patch

import frappe
from frappe.handler import is_valid_http_method

from crm.api.email import send_scheduled_email_now
from crm.tests import CRMTestCase


class TestSendNowAccess(CRMTestCase):
	def test_send_now_requires_post(self):
		with patch.object(frappe.local, "request", frappe._dict(method="GET"), create=True):
			with self.assertRaises(frappe.PermissionError):
				is_valid_http_method(send_scheduled_email_now)
		with patch.object(frappe.local, "request", frappe._dict(method="POST"), create=True):
			is_valid_http_method(send_scheduled_email_now)

	def test_only_the_owner_can_send_now(self):
		self.addCleanup(frappe.set_user, frappe.session.user)
		frappe.set_user("crm.user1@example.com")
		email = frappe._dict(owner="crm.user2@example.com", delivery_status="Scheduled")
		with patch("frappe.get_doc", return_value=email), self.assertRaises(frappe.PermissionError):
			send_scheduled_email_now("another-users-message")
