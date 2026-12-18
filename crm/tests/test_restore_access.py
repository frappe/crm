from unittest.mock import patch

import frappe
from frappe.handler import is_valid_http_method

from crm.fcrm.doctype.fcrm_settings import fcrm_settings
from crm.tests import CRMTestCase


class TestRestoreAccess(CRMTestCase):
	def setUp(self):
		self.addCleanup(frappe.set_user, frappe.session.user)
		self.settings = frappe.get_single("FCRM Settings")

	def test_sales_roles_cannot_restore_settings_or_data(self):
		# Frappe v15 skips only_for while in_test is set.
		with (
			patch.dict(frappe.flags, {"in_test": False}),
			patch.object(fcrm_settings, "after_install") as restore,
			patch.object(fcrm_settings, "create_demo_data") as demo,
		):
			for user in ("crm.user1@example.com", "crm.manager@example.com"):
				frappe.set_user(user)
				for action in (self.settings.restore_defaults, self.settings.restore_demo_data):
					with (
						self.subTest(user=user, action=action.__name__),
						self.assertRaises(frappe.PermissionError),
					):
						action()
			restore.assert_not_called()
			demo.assert_not_called()

	def test_system_manager_can_restore(self):
		frappe.set_user("crm.admin@example.com")
		with (
			patch.dict(frappe.flags, {"in_test": False}),
			patch.object(fcrm_settings, "after_install") as restore,
			patch.object(fcrm_settings, "create_demo_data") as demo,
			patch.object(frappe.db, "set_default"),
		):
			self.settings.restore_defaults(force=True)
			self.settings.restore_demo_data()
			restore.assert_called_once_with(True)
			demo.assert_called_once_with()

	def test_restore_actions_require_post(self):
		settings = fcrm_settings.FCRMSettings
		for action in (settings.restore_defaults, settings.restore_demo_data):
			with patch.object(frappe.local, "request", frappe._dict(method="GET"), create=True):
				with self.assertRaises(frappe.PermissionError):
					is_valid_http_method(action)
			with patch.object(frappe.local, "request", frappe._dict(method="POST"), create=True):
				is_valid_http_method(action)
