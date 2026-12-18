from unittest.mock import patch

import frappe

from crm.fcrm.doctype.erpnext_crm_settings.erpnext_crm_settings import ERPNextCRMSettings
from crm.tests import CRMTestCase


class TestScriptReset(CRMTestCase):
	def test_reset_requires_post_and_script_administration(self):
		self.addCleanup(frappe.set_user, frappe.session.user)
		method = ERPNextCRMSettings.reset_erpnext_form_script
		self.assertEqual(list(frappe.allowed_http_methods_for_whitelisted_func[method]), ["POST"])
		settings = frappe.get_single("ERPNext CRM Settings")
		with patch.dict(frappe.flags, {"in_test": False}):
			for user in ("crm.user1@example.com", "crm.manager@example.com"):
				frappe.set_user(user)
				with self.assertRaises(frappe.PermissionError):
					settings.reset_erpnext_form_script()
			frappe.set_user("crm.admin@example.com")
			with (
				patch.object(frappe.db, "exists", return_value=True),
				patch.object(frappe.db, "set_value") as save,
			):
				self.assertTrue(settings.reset_erpnext_form_script())
				save.assert_called_once()
