# Copyright (c) 2023, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

import json
from types import SimpleNamespace
from unittest.mock import patch

import frappe
from frappe.utils.password import get_decrypted_password

from crm.fcrm.doctype.crm_twilio_settings.crm_twilio_settings import CRMTwilioSettings
from crm.patches.v1_0.encrypt_twilio_api_secret import execute as encrypt_secret_patch
from crm.tests import CRMTestCase

SECRET = "new-twilio-api-secret"


class TestCRMTwilioSettings(CRMTestCase):
	def setUp(self):
		self.addCleanup(frappe.set_user, frappe.session.user)
		frappe.set_user("crm.admin@example.com")

	def test_new_api_secret_is_stored_encrypted(self):
		settings = frappe.get_single("CRM Twilio Settings")
		settings.api_key = settings.api_secret = None
		settings.new_sid = True
		new_key = SimpleNamespace(sid="SK-new", secret=SECRET)

		with patch.object(type(settings), "create_api_key", return_value=new_key):
			settings.set_api_credentials(twilio=None)

		self.assertNotEqual(settings.api_secret, SECRET)
		self.assertNotEqual(frappe.db.get_single_value("CRM Twilio Settings", "api_secret"), SECRET)
		self.assertEqual(frappe.get_single("CRM Twilio Settings").get_password("api_secret"), SECRET)
		self.assertEqual(frappe.db.get_single_value("CRM Twilio Settings", "api_key"), "SK-new")

	def test_patch_encrypts_a_plain_secret_once(self):
		frappe.db.set_single_value("CRM Twilio Settings", "api_secret", SECRET)

		encrypt_secret_patch()
		encrypt_secret_patch()

		self.assertEqual(frappe.db.get_single_value("CRM Twilio Settings", "api_secret"), "*" * len(SECRET))
		self.assertEqual(
			get_decrypted_password("CRM Twilio Settings", "CRM Twilio Settings", "api_secret"), SECRET
		)

	def test_patch_masks_the_secret_in_versions(self):
		version = frappe.get_doc(
			{
				"doctype": "Version",
				"ref_doctype": "CRM Twilio Settings",
				"docname": "CRM Twilio Settings",
				"data": frappe.as_json(
					{"changed": [["api_key", "SK-old", "SK-new"], ["api_secret", "", SECRET]]}
				),
			}
		).insert(ignore_permissions=True)

		encrypt_secret_patch()
		encrypt_secret_patch()

		changed = json.loads(frappe.db.get_value("Version", version.name, "data"))["changed"]
		self.assertEqual(changed, [["api_key", "SK-old", "SK-new"], ["api_secret", "", "*" * len(SECRET)]])

	def test_fetch_applications_takes_post_only(self):
		methods = frappe.allowed_http_methods_for_whitelisted_func[CRMTwilioSettings.fetch_applications]
		self.assertEqual(list(methods), ["POST"])
