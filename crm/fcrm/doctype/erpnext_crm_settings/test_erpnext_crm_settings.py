# Copyright (c) 2024, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from urllib.parse import parse_qs, urlsplit

import frappe
from frappe.tests import IntegrationTestCase, UnitTestCase

from crm.api.integrations import erpnext
from crm.api.integrations.erpnext import get_customer_link, get_quotation_url, prefill_quotation_items
from crm.fcrm.doctype.erpnext_crm_settings import erpnext_crm_settings


class TestERPNextQuotationPermissions(IntegrationTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		deal = frappe.get_doc({"doctype": "CRM Deal", "organization": "Test Org"})
		deal.flags.ignore_mandatory = True
		deal.flags.ignore_links = True
		cls.deal = deal.insert(ignore_permissions=True).name

	def tearDown(self):
		frappe.set_user("Administrator")

	def test_quotation_helpers_need_deal_read(self):
		frappe.set_user("Guest")
		for helper in (get_customer_link, get_quotation_url, prefill_quotation_items):
			with self.subTest(helper=helper.__name__), self.assertRaises(frappe.PermissionError):
				helper(self.deal)

	def test_prefill_allowed_with_deal_read(self):
		self.assertEqual(prefill_quotation_items(self.deal), [])


class TestERPNextCRMSettings(UnitTestCase):
	def test_quotation_url_encodes_values(self):
		settings = frappe._dict(is_erpnext_in_different_site=0, erpnext_company="Acme & Co")
		with (
			patch.multiple(
				erpnext_crm_settings,
				check_deal_permission=lambda crm_deal: None,
				get_quotation_organization=lambda crm_deal, organization: None,
				get_enabled_settings=lambda: settings,
				get_primary_contact=lambda crm_deal: None,
				get_organization_address=lambda organization: None,
				get_local_customer=lambda crm_deal: "Acme & Co",
			),
			patch.object(erpnext, "get_url_to_list", lambda doctype: "http://test/app/quotation"),
		):
			url = get_quotation_url("CRM-DEAL-0001")

		self.assertEqual(
			parse_qs(urlsplit(url).query),
			{
				"quotation_to": ["Customer"],
				"crm_deal": ["CRM-DEAL-0001"],
				"party_name": ["Acme & Co"],
				"company": ["Acme & Co"],
			},
		)

	def test_prospect_gets_the_deal_owners_email(self):
		from frappe.core.doctype.user.test_user import test_user

		settings = frappe._dict(erpnext_company="_Test Company", erpnext_site_url="https://erpnext.test")
		with test_user(roles=["Sales User"], generated_id=True) as owner:
			deal = frappe._dict(name="CRM-DEAL-TEST", deal_owner=owner.name, contacts=[], organization=None)
			with (
				patch.object(erpnext_crm_settings, "get_erpnext_site_client") as get_client,
				patch.object(frappe, "get_cached_doc", return_value=deal),
			):
				erpnext_crm_settings.create_prospect_in_remote_site(deal.name, settings)

		payload = get_client.return_value.post_api.call_args.args[1]
		self.assertEqual(payload["deal_owner"], owner.email)

	def test_prospect_from_administrators_deal_keeps_the_name(self):
		settings = frappe._dict(erpnext_company="_Test Company", erpnext_site_url="https://erpnext.test")
		deal = frappe._dict(name="CRM-DEAL-TEST", deal_owner="Administrator", contacts=[], organization=None)
		with (
			patch.object(erpnext_crm_settings, "get_erpnext_site_client") as get_client,
			patch.object(frappe, "get_cached_doc", return_value=deal),
		):
			erpnext_crm_settings.create_prospect_in_remote_site(deal.name, settings)

		payload = get_client.return_value.post_api.call_args.args[1]
		self.assertEqual(payload["deal_owner"], "Administrator")

	def test_prospect_from_deal_without_owner_has_no_owner(self):
		settings = frappe._dict(erpnext_company="_Test Company", erpnext_site_url="https://erpnext.test")
		deal = frappe._dict(name="CRM-DEAL-TEST", deal_owner=None, contacts=[], organization=None)
		with (
			patch.object(erpnext_crm_settings, "get_erpnext_site_client") as get_client,
			patch.object(frappe, "get_cached_doc", return_value=deal),
		):
			erpnext_crm_settings.create_prospect_in_remote_site(deal.name, settings)

		payload = get_client.return_value.post_api.call_args.args[1]
		self.assertFalse(payload["deal_owner"])


class TestERPNextQuotationAddressPermissions(UnitTestCase):
	def setUp(self):
		self.db = self.enterContext(patch.object(frappe, "db", new=MagicMock()))
		self.db.get_value.side_effect = ["Test Org", "Test Address"]
		self.address = MagicMock()
		self.address.name = "Test Address"
		self.get_address = self.enterContext(
			patch.object(frappe, "get_cached_doc", return_value=self.address)
		)
		self.permission = self.enterContext(patch.object(frappe, "has_permission"))
		self.enterContext(patch("frappe.translate.get_all_translations", return_value={}))
		self.settings = frappe._dict(is_erpnext_in_different_site=0, erpnext_company="Acme & Co")
		self._mock_quotation_helpers()

	def _mock_quotation_helpers(self):
		for name, value in {
			"check_deal_permission": None,
			"get_enabled_settings": self.settings,
			"get_primary_contact": None,
			"get_local_customer": None,
			"create_prospect_in_remote_site": "Test Prospect",
		}.items():
			self.enterContext(patch.object(erpnext_crm_settings, name, return_value=value))
		self.enterContext(patch.object(erpnext, "get_url_to_list", return_value="http://test/app/quotation"))

	def test_rejects_another_organization_before_reading_its_address(self):
		for remote in (0, 1):
			self.settings.is_erpnext_in_different_site = remote
			self.db.get_value.side_effect = ["Test Org"]
			with self.subTest(remote=remote), self.assertRaises(frappe.PermissionError):
				get_quotation_url("CRM-DEAL-0001", "Other Org")
		self.permission.assert_not_called()
		self.get_address.assert_not_called()
		erpnext_crm_settings.create_prospect_in_remote_site.assert_not_called()

	def test_requires_organization_read_before_reading_its_address(self):
		self.permission.side_effect = frappe.PermissionError
		with self.assertRaises(frappe.PermissionError):
			get_quotation_url("CRM-DEAL-0001", "Test Org")
		self.permission.assert_called_once_with("CRM Organization", "read", doc="Test Org", throw=True)
		self.db.get_value.assert_called_once_with("CRM Deal", "CRM-DEAL-0001", "organization")
		self.get_address.assert_not_called()

	def test_requires_address_read(self):
		self.address.check_permission.side_effect = frappe.PermissionError
		with self.assertRaises(frappe.PermissionError):
			get_quotation_url("CRM-DEAL-0001", "Test Org")
		self.address.check_permission.assert_called_once_with("read")
		erpnext_crm_settings.create_prospect_in_remote_site.assert_not_called()

	def test_uses_readable_deal_address_for_local_and_remote_quotations(self):
		for remote in (0, 1):
			self.settings.is_erpnext_in_different_site = remote
			for organization in (None, "Test Org"):
				self.db.get_value.side_effect = ["Test Org", "Test Address"]
				with self.subTest(remote=remote, organization=organization):
					url = get_quotation_url("CRM-DEAL-0001", organization)
					self.assertEqual(parse_qs(urlsplit(url).query)["customer_address"], ["Test Address"])
		self.assertEqual(self.permission.call_count, 4)
		self.assertEqual(self.address.check_permission.call_count, 4)

	def test_deal_without_organization_omits_address(self):
		self.db.get_value.side_effect = [None]
		url = get_quotation_url("CRM-DEAL-0001")
		self.assertNotIn("customer_address", parse_qs(urlsplit(url).query))
		self.permission.assert_not_called()
		self.get_address.assert_not_called()

	def test_cannot_supply_organization_for_deal_without_one(self):
		self.db.get_value.side_effect = [None]
		with self.assertRaises(frappe.PermissionError):
			get_quotation_url("CRM-DEAL-0001", "Other Org")
		self.permission.assert_not_called()
		self.get_address.assert_not_called()

	def test_organization_without_address_omits_address(self):
		self.db.get_value.side_effect = ["Test Org", None]
		url = get_quotation_url("CRM-DEAL-0001", "Test Org")
		self.assertNotIn("customer_address", parse_qs(urlsplit(url).query))
		self.permission.assert_called_once_with("CRM Organization", "read", doc="Test Org", throw=True)
		self.get_address.assert_not_called()


class TestERPNextSettingsButtonsNeedWrite(IntegrationTestCase):
	def tearDown(self):
		frappe.set_user("Administrator")

	def test_buttons_check_write_on_the_settings(self):
		settings = frappe.get_single("ERPNext CRM Settings")
		with patch.object(settings, "check_permission", side_effect=frappe.PermissionError) as check:
			for button in (settings.run_product_sync, settings.get_external_companies):
				with self.subTest(button=button.__name__), self.assertRaises(frappe.PermissionError):
					button()
		check.assert_called_with("write")


class TestDealQuotationsAreBounded(UnitTestCase):
	def setUp(self):
		self.settings = frappe._dict(
			enabled=1, is_erpnext_in_different_site=0, erpnext_site_url="https://erp"
		)
		self.enterContext(patch.object(frappe, "get_single", return_value=self.settings))
		self.enterContext(patch.object(frappe, "has_permission", return_value=True))

	def test_local_quotations_are_limited(self):
		with patch.object(frappe, "get_list", return_value=[]) as get_list:
			erpnext.get_deal_quotations("CRM-DEAL-0001")
		self.assertEqual(get_list.call_args.kwargs["limit"], erpnext.QUOTATIONS_LIMIT)

	def test_remote_quotations_are_limited(self):
		self.settings.is_erpnext_in_different_site = 1
		client = MagicMock()
		client.get_list.return_value = [{"name": "QTN-1"}]
		with patch.object(erpnext_crm_settings, "get_erpnext_site_client", return_value=client):
			rows = erpnext.get_deal_quotations("CRM-DEAL-0001")
		self.assertEqual(client.get_list.call_args.kwargs["limit_page_length"], erpnext.QUOTATIONS_LIMIT)
		self.assertEqual(rows[0]["url"], "https://erp/app/quotation/QTN-1")


class TestDealContactOnSalesOrder(UnitTestCase):
	"""ERPNext refuses a Sales Order whose contact is not linked to its customer."""

	def drop(self, from_deal=True, linked=False, is_new=True):
		order = SimpleNamespace(
			customer="Acme",
			contact_person="Asha",
			contact_email="asha@example.com",
			items=[frappe._dict(prevdoc_docname="QTN-1")],
			is_new=lambda: is_new,
		)
		order.set = lambda field, value: setattr(order, field, value)
		with (
			patch.object(erpnext_crm_settings, "is_deal_quotation_contact", return_value=from_deal),
			patch.object(frappe, "db", new=MagicMock()) as db,
		):
			db.exists.return_value = linked
			erpnext_crm_settings.drop_unlinked_deal_contact(order, None)
		return order

	def test_unlinked_deal_contact_is_cleared(self):
		order = self.drop()
		self.assertIsNone(order.contact_person)
		self.assertIsNone(order.contact_email)

	def test_other_contacts_are_kept(self):
		for case in ({"linked": True}, {"from_deal": False}, {"is_new": False}):
			with self.subTest(**case):
				self.assertEqual(self.drop(**case).contact_person, "Asha")
