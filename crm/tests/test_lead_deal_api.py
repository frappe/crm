import json

import frappe
from frappe.permissions import add_user_permission
from frappe.tests import IntegrationTestCase

from crm.api import deal as deal_api
from crm.api import exchange_rate as old_exchange_rate
from crm.api import lead as lead_api
from crm.api.deal import ui as deal_ui
from crm.fcrm.doctype.crm_call_log import crm_call_log as old_call_log
from crm.fcrm.doctype.crm_call_log.test_crm_call_log import create_test_call_log
from crm.fcrm.doctype.crm_deal import api as old_deal_ui
from crm.fcrm.doctype.crm_deal import crm_deal as old_deal
from crm.fcrm.doctype.crm_deal.test_crm_deal import (
	create_test_contact,
	create_test_deal,
	create_test_user_without_deal_access,
)
from crm.fcrm.doctype.crm_lead import crm_lead as old_lead
from crm.fcrm.doctype.crm_products import crm_products as old_products
from crm.permissions.test_org_hierarchy import make_user
from crm.tests.test_record_api import AgentApiRules, DeprecatedPathRules


class TestLeadApiRules(AgentApiRules, IntegrationTestCase):
	api_module = lead_api
	methods = frozenset({"convert_to_deal", "create_lead_from_call_log"})


class TestDealApiRules(AgentApiRules, IntegrationTestCase):
	api_module = deal_api
	methods = frozenset(
		{
			"create_deal",
			"add_contact",
			"remove_contact",
			"set_primary_contact",
			"get_product_rate_details",
			"get_exchange_rate",
		}
	)
	reads = frozenset({"get_product_rate_details", "get_exchange_rate"})

	def test_reads_are_read_only(self):
		for name in self.reads:
			self.assertTrue(getattr(getattr(deal_api, name), "read_only", False), name)


class TestDealUiRules(AgentApiRules, IntegrationTestCase):
	api_module = deal_ui
	methods = frozenset({"get_deal_contacts"})
	reads = frozenset({"get_deal_contacts"})


class TestLeadDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = old_lead
	moved = frozenset({"convert_to_deal"})


class TestDealDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = old_deal
	moved = frozenset({"create_deal", "add_contact", "remove_contact", "set_primary_contact"})


class TestDealUiDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = old_deal_ui
	moved = frozenset({"get_deal_contacts"})


class TestProductsDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = old_products
	moved = frozenset({"get_product_rate_details"})


class TestExchangeRateDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = old_exchange_rate
	moved = frozenset({"get_exchange_rate"})


class TestReleasedHelperPaths(IntegrationTestCase):
	"""Custom apps import these helpers from the DocType modules."""

	def test_moved_helpers_stay_importable(self):
		released = {
			old_lead: (
				"validate_conversion_access",
				"lock_lead",
				"existing_deal",
				"settle_converted",
				"mark_converted",
			),
			old_deal: ("create_organization", "contact_exists", "create_contact"),
			old_products: ("get_deal_product_rate",),
		}
		for module, names in released.items():
			for name in names:
				self.assertTrue(callable(getattr(module, name, None)), f"{module.__name__}.{name}")


class TestConvertToDeal(IntegrationTestCase):
	def make_lead(self, **values):
		return frappe.get_doc(
			{"doctype": "CRM Lead", "first_name": "Convert", "lead_owner": "Administrator", **values}
		).insert()

	def test_converts_with_deal_fields_and_refuses_a_second_time(self):
		lead = self.make_lead(organization="Lead API Org")
		deal = lead_api.convert_to_deal(lead.name, deal={"deal_value": 900})

		self.assertEqual(frappe.db.get_value("CRM Deal", deal, ["lead", "deal_value"]), (lead.name, 900))
		self.assertTrue(frappe.db.get_value("CRM Lead", lead.name, "converted"))
		with self.assertRaises(frappe.ValidationError):
			lead_api.convert_to_deal(lead.name)
		self.assertEqual(lead_api.convert_to_deal(lead.name, if_converted="Return Existing"), deal)

	def test_old_path_takes_the_deal_as_json_text(self):
		lead = self.make_lead()
		deal = old_lead.convert_to_deal(lead=lead.name, deal=json.dumps({"deal_value": 450}))
		self.assertEqual(frappe.db.get_value("CRM Deal", deal, "deal_value"), 450)

	def test_lead_method_skips_the_check_when_its_doc_ignores_permissions(self):
		lead = self.make_lead()
		frappe.set_user(create_test_user_without_deal_access())
		try:
			with self.assertRaises(frappe.PermissionError):
				lead_api.convert_to_deal(lead.name)
			lead.flags.ignore_permissions = True
			self.assertTrue(lead.convert_to_deal())
		finally:
			frappe.set_user("Administrator")


class TestCreateLeadFromCallLog(IntegrationTestCase):
	def test_old_path_takes_the_released_json_text(self):
		for call_log in (
			lambda call: call.name,
			lambda call: {"name": call.name},
			lambda call: json.dumps({"name": call.name}),
			lambda call: json.dumps(call.name),
		):
			call = create_test_call_log(from_number="+1555000111")
			lead = old_call_log.create_lead_from_call_log(
				call_log(call), json.dumps({"first_name": "Released", "not_a_field": 1})
			)
			self.assertEqual(frappe.db.get_value("CRM Lead", lead, "first_name"), "Released")
			call.reload()
			self.assertTrue(call.has_link("CRM Lead", lead))

	def test_old_path_refuses_details_that_are_not_an_object(self):
		call = create_test_call_log()
		with self.assertRaises(frappe.ValidationError):
			old_call_log.create_lead_from_call_log(call.name, "[1, 2]")

	def test_old_path_refuses_a_call_log_without_a_name(self):
		for call_log in ({}, "{}"):
			with self.assertRaises(frappe.ValidationError, msg=call_log):
				old_call_log.create_lead_from_call_log(call_log)

	def test_new_path_defaults_the_name_and_number_from_the_call(self):
		call = create_test_call_log(from_number="+1555000222")
		lead = frappe.get_doc("CRM Lead", lead_api.create_lead_from_call_log(call.name))
		self.assertEqual(lead.mobile_no, "+1555000222")
		self.assertEqual(lead.lead_owner, "Administrator")


class TestCreateDeal(IntegrationTestCase):
	def test_leaves_the_callers_dict_as_it_was(self):
		doc = {
			"organization_name": "Create Deal Dict Org",
			"first_name": "Dict",
			"email": "create-deal-dict@example.com",
			"deal_value": 300,
		}
		before = dict(doc)
		deal = frappe.get_doc("CRM Deal", deal_api.create_deal(doc))

		self.assertEqual(doc, before)
		self.assertEqual(deal.deal_value, 300)
		self.assertEqual(
			frappe.db.get_value("CRM Organization", deal.organization, "organization_name"),
			"Create Deal Dict Org",
		)
		self.assertEqual(len(deal.contacts), 1)

	def test_links_a_given_organization_and_contact(self):
		contact = create_test_contact(first_name="Given", email="create-deal-given@example.com")
		organization = create_test_deal(organization="Create Deal Given Org").organization
		deal = frappe.get_doc(
			"CRM Deal", deal_api.create_deal({"organization": organization, "contact": contact.name})
		)
		self.assertEqual(deal.organization, organization)
		self.assertEqual(deal.contacts[0].contact, contact.name)

	def test_user_permissions_apply_to_the_new_deal(self):
		user = make_user("create-deal-rep@example.com", roles=["Sales User"]).name
		allowed, other = (
			frappe.get_doc(doctype="CRM Territory", territory_name=f"Create Deal {name}")
			.insert(ignore_permissions=True, ignore_if_duplicate=True)
			.name
			for name in ("Allowed", "Other")
		)
		add_user_permission("CRM Territory", allowed, user, ignore_permissions=True)

		with self.set_user(user):
			deal = deal_api.create_deal({"first_name": "In", "territory": allowed})
			self.assertEqual(frappe.db.get_value("CRM Deal", deal, "territory"), allowed)
			with self.assertRaises(frappe.PermissionError):
				deal_api.create_deal({"first_name": "Out", "territory": other})

	def test_old_path_returns_the_name(self):
		name = old_deal.create_deal({"organization_name": "Create Deal Old Org"})
		self.assertTrue(frappe.db.exists("CRM Deal", name))


class TestDealContacts(IntegrationTestCase):
	def test_add_set_primary_remove(self):
		deal = create_test_deal(organization="Deal Contacts API Org")
		first = create_test_contact(first_name="First", email="deal-api-first@example.com")
		second = create_test_contact(first_name="Second", email="deal-api-second@example.com")

		self.assertTrue(deal_api.add_contact(deal.name, first.name))
		self.assertTrue(deal_api.add_contact(deal.name, second.name))
		self.assertTrue(deal_api.set_primary_contact(deal.name, second.name))
		contacts = deal_ui.get_deal_contacts(deal.name)
		self.assertEqual([row["name"] for row in contacts], [second.name, first.name])
		self.assertEqual(frappe.db.get_value("CRM Deal", deal.name, "email"), "deal-api-second@example.com")

		self.assertTrue(deal_api.remove_contact(deal.name, second.name))
		self.assertEqual([row["name"] for row in deal_ui.get_deal_contacts(deal.name)], [first.name])

	def test_needs_write_access_to_the_deal(self):
		deal = create_test_deal(organization="Deal Contacts Denied Org")
		contact = create_test_contact(first_name="Denied", email="deal-api-denied@example.com")
		frappe.set_user(create_test_user_without_deal_access())
		try:
			for method in (deal_api.add_contact, deal_api.remove_contact, deal_api.set_primary_contact):
				with self.assertRaises(frappe.PermissionError, msg=method.__name__):
					method(deal.name, contact.name)
		finally:
			frappe.set_user("Administrator")


class TestProductRateDetails(IntegrationTestCase):
	def setUp(self):
		code = "LEAD-DEAL-API-PRODUCT"
		if not frappe.db.exists("CRM Product", code):
			frappe.get_doc(
				{
					"doctype": "CRM Product",
					"product_code": code,
					"product_name": "API Widget",
					"standard_rate": 75,
				}
			).insert()
		self.product = code

	def test_returns_the_name_and_standard_rate(self):
		deal = create_test_deal(organization="Product Rate Org")
		for args in ((self.product,), (self.product, deal.name), (self.product, "new-crm-deal-abc")):
			self.assertEqual(
				deal_api.get_product_rate_details(*args), {"product_name": "API Widget", "rate": 75}, args
			)

	def test_old_path_answers_the_same(self):
		self.assertEqual(
			old_products.get_product_rate_details(self.product), {"product_name": "API Widget", "rate": 75}
		)

	def test_needs_access_to_products(self):
		frappe.set_user(create_test_user_without_deal_access())
		try:
			with self.assertRaises(frappe.PermissionError):
				deal_api.get_product_rate_details(self.product)
		finally:
			frappe.set_user("Administrator")
