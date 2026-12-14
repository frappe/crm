from unittest.mock import patch

import frappe
from frappe.email.receive import InboundMail
from frappe.tests import IntegrationTestCase

from crm.api.settings import create_email_account
from crm.patches.v1_0.stop_appending_email_to_lead import execute as run_patch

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


class TestStopAppendingEmailToLeadPatch(IntegrationTestCase):
	def tearDown(self):
		frappe.db.rollback()

	def _account(self, name, enable_incoming, append_to=None, folder_append_to=None):
		account = frappe.get_doc(
			{
				"doctype": "Email Account",
				"email_account_name": name,
				"email_id": f"{frappe.scrub(name)}@example.com",
				"enable_incoming": enable_incoming,
				"append_to": append_to,
				"imap_folder": [{"folder_name": "INBOX", "append_to": folder_append_to}],
			}
		)
		account.flags.ignore_mandatory = True
		account.flags.ignore_validate = True
		return account.insert(ignore_permissions=True)

	def _after_patch(self, account):
		run_patch()
		return frappe.get_doc("Email Account", account.name)

	def test_incoming_account_keeps_creating_leads(self):
		account = self._after_patch(self._account("Patch IMAP", 1, folder_append_to="CRM Lead"))

		self.assertFalse(account.imap_folder[0].append_to)
		self.assertTrue(account.create_lead_from_incoming_email)

	def test_incoming_frappe_mail_account_keeps_creating_leads(self):
		account = self._after_patch(self._account("Patch Frappe Mail", 1, append_to="CRM Lead"))

		self.assertFalse(account.append_to)
		self.assertTrue(account.create_lead_from_incoming_email)

	def test_account_without_incoming_is_only_cleared(self):
		account = self._after_patch(self._account("Patch Outgoing", 0, append_to="CRM Lead"))

		self.assertFalse(account.append_to)
		self.assertFalse(account.create_lead_from_incoming_email)

	def test_other_append_to_is_left_alone(self):
		account = self._after_patch(self._account("Patch Other", 1, folder_append_to="ToDo"))

		self.assertEqual(account.imap_folder[0].append_to, "ToDo")
		self.assertFalse(account.create_lead_from_incoming_email)
