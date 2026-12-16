# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from crm.patches.v1_0.migrate_from_frappe_whatsapp import save_settings_with_url
from crm.tests import requires_whatsapp

DEFAULT_URL = "https://graph.facebook.com"
VALIDATE = "whatsapp.whatsapp.doctype.wa_settings.wa_settings.WASettings.validate"


def accept_any_url(settings):
	"""What a whatsapp release without an API URL check does."""


def refuse_every_url(settings):
	frappe.throw("refused")


def refuse_other_urls(settings):
	"""What a whatsapp release that checks the API URL does with one it does not accept."""
	if settings.whatsapp_api_url != DEFAULT_URL:
		frappe.throw("WhatsApp API URL must be an https URL")


@requires_whatsapp
class TestCopyWhatsAppApiUrl(IntegrationTestCase):
	def setUp(self):
		super().setUp()
		self.settings = frappe.get_single("WA Settings")
		self.settings.whatsapp_api_version = "v26.0"

	def test_a_url_wa_settings_refuses_is_logged_and_the_default_is_kept(self):
		with (
			patch(VALIDATE, refuse_other_urls, create=True),
			patch("frappe.log_error") as log_error,
		):
			save_settings_with_url(self.settings, "http://legacy.example.com")

		self.assertEqual(frappe.db.get_single_value("WA Settings", "whatsapp_api_url"), DEFAULT_URL)
		self.assertIn("http://legacy.example.com", log_error.call_args.kwargs["message"])

	def test_a_url_wa_settings_accepts_is_copied(self):
		with patch(VALIDATE, accept_any_url, create=True):
			save_settings_with_url(self.settings, "https://legacy.example.com")

		self.assertEqual(
			frappe.db.get_single_value("WA Settings", "whatsapp_api_url"), "https://legacy.example.com"
		)

	def test_a_refused_default_url_still_fails(self):
		with patch(VALIDATE, refuse_every_url, create=True):
			with self.assertRaises(frappe.ValidationError):
				save_settings_with_url(self.settings, DEFAULT_URL)
