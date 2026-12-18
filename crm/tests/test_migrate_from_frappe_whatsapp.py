# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import now_datetime

from crm.install import after_app_install
from crm.patches.v1_0 import migrate_from_frappe_whatsapp as migration
from crm.tests import requires_whatsapp
from crm.tests.test_whatsapp_conversation import WhatsAppConversationCase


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


class TestCopyOldData(WhatsAppConversationCase):
	def test_inactive_account_is_copied_as_disabled(self):
		for status, disabled in (("Inactive", 1), ("Active", 0)):
			with self.subTest(status=status):
				name = f"_Test Old {frappe.generate_hash(length=6)}"
				migration._copy_account(
					frappe._dict(name=name, account_name=name, status=status, phone_id=name)
				)

				self.assertEqual(frappe.db.get_value("WA Account", name, "disabled"), disabled)

	def test_message_without_an_account_goes_to_the_default_of_its_direction(self):
		outgoing = self._account("crm")
		defaults = {"Incoming": self.account, "Outgoing": outgoing}

		self.assertEqual(self._copied_account(defaults, type="Incoming"), self.account)
		self.assertEqual(self._copied_account(defaults, type="Outgoing"), outgoing)

	def test_message_keeps_the_account_it_has(self):
		other = self._account("crm")
		defaults = {"Incoming": other, "Outgoing": other}

		self.assertEqual(
			self._copied_account(defaults, type="Incoming", whatsapp_account=self.account), self.account
		)

	def _copied_account(self, defaults: dict, **fields) -> str:
		number = self.number.lstrip("+")
		old = frappe._dict(
			name=frappe.generate_hash(length=10),
			creation=now_datetime(),
			content_type="text",
			message="Hi",
			**fields,
		)
		old["from" if old.type == "Incoming" else "to"] = number
		migration._copy_message(old, {}, defaults)

		message = frappe.db.get_value("WA Message", old.name, ["whatsapp_account", "to"], as_dict=True)
		self.assertEqual(
			frappe.db.get_value("WA Profile", message.to, "whatsapp_account"), message.whatsapp_account
		)
		return message.whatsapp_account


class TestWhatsAppInstalledAfterCRM(WhatsAppConversationCase):
	"""CRM's patches already ran without the app, so installing it has to finish their work."""

	def test_chat_stays_on_one_record_and_fills_its_last_message_time(self):
		older, newer = self._lead(), self._lead()
		self._legacy_link("CRM Lead", older)
		self._legacy_link("CRM Lead", newer)
		received_at = now_datetime()
		frappe.get_doc(
			{
				"doctype": "WA Message",
				"name": frappe.generate_hash(length=10),
				"docstatus": 1,
				"direction": "Incoming",
				"to": self.profile,
				"reference_doctype": "CRM Lead",
				"reference_docname": older,
				"creation": received_at,
			}
		).db_insert()

		after_app_install("whatsapp")

		self.assertEqual(self._held(), {("CRM Lead", older)})
		self.assertEqual(frappe.db.get_value("CRM Lead", older, "last_inbound_at"), received_at)
