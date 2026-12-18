# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from crm.patches.v1_0 import migrate_from_frappe_whatsapp as migration
from crm.tests import requires_whatsapp


@requires_whatsapp
class TestCopyWhatsAppApiUrl(IntegrationTestCase):
	def test_refused_url_keeps_settings_and_copies_version(self):
		settings = frappe.get_single("WA Settings")
		url = settings.whatsapp_api_url
		account = frappe._dict(url="http://legacy.example.com", version="v26.0")
		with (
			patch.object(frappe.db, "get_single_value", return_value="legacy"),
			patch.object(frappe.db, "get_value", return_value=account),
			patch.object(frappe, "get_single", return_value=settings),
			patch.object(settings, "save") as save,
			patch.dict(frappe.conf, {"allow_tests": 0}),
		):
			migration._copy_settings()

		save.assert_called_once_with(ignore_permissions=True)
		self.assertEqual(settings.whatsapp_api_url, url)
		self.assertEqual(settings.whatsapp_api_version, account.version)
