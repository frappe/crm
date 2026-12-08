# Copyright (c) 2023, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

import frappe
from frappe.tests import IntegrationTestCase

from crm.fcrm.doctype.crm_deal.test_crm_deal import create_test_deal


class TestCRMOrganization(IntegrationTestCase):
	def tearDown(self) -> None:
		frappe.db.rollback()

	def test_negative_annual_revenue_rejected(self):
		"""Test that annual_revenue rejects negative values"""
		with self.assertRaises(frappe.NonNegativeError):
			frappe.get_doc(
				{
					"doctype": "CRM Organization",
					"organization_name": "Negative Revenue Org",
					"annual_revenue": -100,
				}
			).insert()

	def test_new_logo_reaches_every_deal(self):
		organization = create_organization("Logo Change Org", "/files/old.png")
		fetched = create_test_deal(organization=organization.name)
		enriched = create_test_deal(organization=organization.name, organization_logo="/files/enriched.png")
		empty = create_test_deal(organization=organization.name)
		frappe.db.set_value("CRM Deal", empty.name, "organization_logo", "")

		organization.organization_logo = "/files/new.png"
		organization.save()

		self.assertEqual(deal_logo(fetched), "/files/new.png")
		self.assertEqual(deal_logo(enriched), "/files/new.png")
		self.assertEqual(deal_logo(empty), "/files/new.png")

	def test_removed_logo_clears_only_deals_that_showed_it(self):
		organization = create_organization("Logo Removed Org", "/files/old.png")
		fetched = create_test_deal(organization=organization.name)
		enriched = create_test_deal(organization=organization.name, organization_logo="/files/enriched.png")

		organization.organization_logo = ""
		organization.save()

		self.assertFalse(deal_logo(fetched))
		self.assertEqual(deal_logo(enriched), "/files/enriched.png")

	def test_save_without_logo_change_keeps_deal_logos(self):
		organization = create_organization("Logo Kept Org", "/files/old.png")
		deal = create_test_deal(organization=organization.name)
		frappe.db.set_value("CRM Deal", deal.name, "organization_logo", "")

		organization.website = "https://example.com"
		organization.save()

		self.assertFalse(deal_logo(deal))

	def test_logo_change_leaves_other_organizations_deals(self):
		organization = create_organization("Logo Org A", "/files/old.png")
		other = create_organization("Logo Org B", "/files/old.png")
		other_deal = create_test_deal(organization=other.name)

		organization.organization_logo = "/files/new.png"
		organization.save()

		self.assertEqual(deal_logo(other_deal), "/files/old.png")

	def test_patch_gives_deals_their_organizations_current_logo(self):
		from crm.patches.v1_0.refresh_stale_deal_organization_logo import execute

		organization = create_organization("Stale Logo Org", "/files/old.png")
		stale = create_test_deal(organization=organization.name)
		enriched = create_test_deal(
			organization=organization.name, organization_logo="https://example.com/a.png"
		)
		bare = create_organization("No Logo Org", "")
		fallback = create_test_deal(organization=bare.name, organization_logo="https://example.com/b.png")
		organization.db_set("organization_logo", "/files/new.png")

		execute()

		self.assertEqual(deal_logo(stale), "/files/new.png")
		self.assertEqual(deal_logo(enriched), "/files/new.png")
		self.assertEqual(deal_logo(fallback), "https://example.com/b.png")


def create_organization(organization_name: str, organization_logo: str):
	return frappe.get_doc(
		{
			"doctype": "CRM Organization",
			"organization_name": organization_name,
			"organization_logo": organization_logo,
		}
	).insert()


def deal_logo(deal) -> str | None:
	return frappe.db.get_value("CRM Deal", deal.name, "organization_logo")
