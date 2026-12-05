from unittest.mock import patch

import frappe
from frappe.email.receive import InboundMail
from frappe.tests import IntegrationTestCase

from crm.api.settings import create_email_account

EMAIL_ACCOUNT = "frappe.email.doctype.email_account.email_account.EmailAccount"

MAIL_FROM_STRANGER = b"""From: Stranger <stranger@example.com>
To: portal-gmail@example.com
Subject: Pricing question
Message-ID: <stranger-1@example.com>
Date: Fri, 04 Dec 2026 10:00:00 +0000
Content-Type: text/plain; charset="utf-8"

Hello, what does it cost?
"""


class TestCreateEmailAccount(IntegrationTestCase):
	def tearDown(self):
		frappe.db.rollback()

	def _create(self, service, **data):
		create_email_account(
			{
				"service": service,
				"email_id": f"portal-{frappe.scrub(service)}@example.com",
				"email_account_name": f"Portal {service}",
				"enable_incoming": 1,
				"enable_outgoing": 1,
				"password": "secret",
				"api_key": "key",
				"api_secret": "secret",
				"frappe_mail_site": "https://mail.example.com",
				**data,
			}
		)
		return frappe.get_doc("Email Account", f"Portal {service}")

	@patch(f"{EMAIL_ACCOUNT}.get_incoming_server")
	def test_imap_account_does_not_append_to_lead(self, _server):
		account = self._create("GMail")

		self.assertEqual([f.folder_name for f in account.imap_folder], ["INBOX"])
		self.assertFalse(account.imap_folder[0].append_to)

	@patch(f"{EMAIL_ACCOUNT}.validate_frappe_mail_settings")
	def test_frappe_mail_account_does_not_append_to_lead(self, _validate):
		account = self._create("Frappe Mail")

		self.assertFalse(account.append_to)

	@patch(f"{EMAIL_ACCOUNT}.get_incoming_server")
	def test_create_lead_setting_is_saved(self, _server):
		account = self._create("GMail", create_lead_from_incoming_email=True)

		self.assertTrue(account.create_lead_from_incoming_email)

	def _pull_mail_from_stranger(self, account):
		InboundMail(MAIL_FROM_STRANGER, account, 1, 0, account.imap_folder[0].append_to).process()
		return frappe.db.exists("CRM Lead", {"email": "stranger@example.com"})

	@patch(f"{EMAIL_ACCOUNT}.get_incoming_server")
	def test_mail_from_stranger_creates_no_lead_when_setting_is_off(self, _server):
		self.assertFalse(self._pull_mail_from_stranger(self._create("GMail")))

	@patch(f"{EMAIL_ACCOUNT}.get_incoming_server")
	def test_mail_from_stranger_creates_lead_when_setting_is_on(self, _server):
		account = self._create("GMail", create_lead_from_incoming_email=True)

		self.assertTrue(self._pull_mail_from_stranger(account))

