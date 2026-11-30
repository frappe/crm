# Copyright (c) 2023, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

import frappe
from crm.tests import CRMTestCase as FrappeTestCase
from crm.api.organization import (
	ensure_organization_fields,
	get_organization_tab_counts,
	update_organization_status,
	bulk_update_organization_status,
)
from crm.api.doc import get_data


def get_or_create_sales_user():
	email = "test-sales-user@example.com"
	if not frappe.db.exists("User", email):
		frappe.get_doc(
			{
				"doctype": "User",
				"email": email,
				"first_name": "Test Sales",
				"roles": [{"role": "Sales User"}],
			}
		).insert(ignore_permissions=True)
	return email


class TestCRMOrganization(FrappeTestCase):
	def setUp(self):
		ensure_organization_fields()
		frappe.set_user("Administrator")

	def test_ensure_organization_fields(self):
		"""Test that ensure_organization_fields is a safe no-op and schema is intact."""
		meta = frappe.get_meta("CRM Organization")
		self.assertTrue(meta.has_field("status"))

		cols = frappe.db.get_table_columns("CRM Organization")
		self.assertIn("status", cols)

		# Check no records have NULL or empty status
		invalid_count = frappe.db.sql("""
			SELECT COUNT(*) FROM `tabCRM Organization`
			WHERE status IS NULL OR status = ''
		""")[0][0]
		self.assertEqual(invalid_count, 0)

	def test_tab_counts_and_filtering(self):
		"""Test tab counts match actual database queries for All, Active, Inactive."""
		counts = get_organization_tab_counts()
		self.assertIn("all", counts)
		self.assertIn("active", counts)
		self.assertIn("inactive", counts)
		self.assertEqual(counts["all"], counts["active"] + counts["inactive"])

		# Query get_data for each tab and verify total_count matches
		res_all = get_data(doctype="CRM Organization", filters={}, order_by="modified desc")
		self.assertEqual(res_all["total_count"], counts["all"])

		res_active = get_data(doctype="CRM Organization", filters={}, order_by="modified desc", default_filters={"status": "Active"})
		self.assertEqual(res_active["total_count"], counts["active"])

		res_inactive = get_data(doctype="CRM Organization", filters={}, order_by="modified desc", default_filters={"status": "Inactive"})
		self.assertEqual(res_inactive["total_count"], counts["inactive"])

	def test_update_status_and_tab_counts_reflection(self):
		"""Test updating an organization status updates counts and filters correctly."""
		# Pick an organization
		org = frappe.get_all("CRM Organization", limit=1)[0].name
		orig_status = frappe.db.get_value("CRM Organization", org, "status") or "Active"

		try:
			# Change to Inactive
			update_organization_status(org, "Inactive")
			counts_after_inactive = get_organization_tab_counts()
			self.assertGreaterEqual(counts_after_inactive["inactive"], 1)

			res_inactive = get_data(doctype="CRM Organization", filters={}, order_by="modified desc", default_filters={"status": "Inactive"})
			inactive_names = [r["name"] for r in res_inactive["data"]]
			self.assertIn(org, inactive_names)
			self.assertEqual(res_inactive["total_count"], counts_after_inactive["inactive"])

			# Change back to Active
			update_organization_status(org, "Active")
			counts_after_active = get_organization_tab_counts()
			res_active = get_data(doctype="CRM Organization", filters={}, order_by="modified desc", default_filters={"status": "Active"})
			active_names = [r["name"] for r in res_active["data"]]
			self.assertIn(org, active_names)
			self.assertEqual(res_active["total_count"], counts_after_active["active"])
		finally:
			update_organization_status(org, orig_status)

	def test_bulk_update_organization_status(self):
		"""Test bulk updating status of organizations."""
		orgs = [o.name for o in frappe.get_all("CRM Organization", limit=2)]
		if not orgs:
			return

		try:
			res = bulk_update_organization_status(orgs, "Inactive")
			self.assertEqual(res["updated"], len(orgs))
			for name in orgs:
				self.assertEqual(frappe.db.get_value("CRM Organization", name, "status"), "Inactive")

			res2 = bulk_update_organization_status(orgs, "Active")
			self.assertEqual(res2["updated"], len(orgs))
			for name in orgs:
				self.assertEqual(frappe.db.get_value("CRM Organization", name, "status"), "Active")
		finally:
			bulk_update_organization_status(orgs, "Active")

	def test_invalid_status_values(self):
		"""Test that updating status with invalid values raises ValidationError."""
		org = frappe.get_all("CRM Organization", limit=1)[0].name
		with self.assertRaises(frappe.ValidationError):
			update_organization_status(org, "Pending")

		with self.assertRaises(frappe.ValidationError):
			update_organization_status(org, "")

		with self.assertRaises(frappe.ValidationError):
			bulk_update_organization_status([org], "Invalid")

	def test_legacy_null_or_empty_status(self):
		"""Test that legacy NULL or empty status is counted under active and safely migrated."""
		org = frappe.get_all("CRM Organization", limit=1)[0].name
		orig_status = frappe.db.get_value("CRM Organization", org, "status") or "Active"
		try:
			frappe.db.set_value("CRM Organization", org, "status", None, update_modified=False)
			counts = get_organization_tab_counts()
			self.assertIn("active", counts)
			self.assertGreaterEqual(counts["active"], 1)

			from crm.patches.v1_0.migrate_organization_status import execute as run_migration
			run_migration()

			migrated = frappe.db.get_value("CRM Organization", org, "status")
			self.assertEqual(migrated, "Active")
		finally:
			frappe.db.set_value("CRM Organization", org, "status", orig_status, update_modified=False)

	def test_unauthorized_user_update_status(self):
		"""Test that a user without permission cannot update organization status."""
		sales_user = get_or_create_sales_user()
		unauth_org = frappe.get_doc(
			{
				"doctype": "CRM Organization",
				"organization_name": "Test Unauth Org 123",
				"status": "Active",
			}
		).insert(ignore_permissions=True)

		try:
			frappe.set_user(sales_user)
			with self.assertRaises(frappe.PermissionError):
				update_organization_status(unauth_org.name, "Inactive")
		finally:
			frappe.set_user("Administrator")
			frappe.delete_doc("CRM Organization", unauth_org.name, force=True)

	def test_bulk_update_mixed_authorized_and_unauthorized(self):
		"""Test bulk update skips unauthorized records and only updates authorized ones."""
		sales_user = get_or_create_sales_user()
		unauth_org = frappe.get_doc(
			{
				"doctype": "CRM Organization",
				"organization_name": "Test Unauth Org Bulk",
				"status": "Active",
			}
		).insert(ignore_permissions=True)

		auth_org = frappe.get_doc(
			{
				"doctype": "CRM Organization",
				"organization_name": "Test Auth Org Bulk",
				"status": "Active",
			}
		).insert(ignore_permissions=True)
		frappe.db.set_value("CRM Organization", auth_org.name, "owner", sales_user, update_modified=False)

		try:
			frappe.set_user(sales_user)
			res = bulk_update_organization_status([auth_org.name, unauth_org.name], "Inactive")
			self.assertEqual(res["updated"], 1)

			frappe.set_user("Administrator")
			self.assertEqual(frappe.db.get_value("CRM Organization", auth_org.name, "status"), "Inactive")
			self.assertEqual(frappe.db.get_value("CRM Organization", unauth_org.name, "status"), "Active")
		finally:
			frappe.set_user("Administrator")
			frappe.delete_doc("CRM Organization", unauth_org.name, force=True)
			frappe.delete_doc("CRM Organization", auth_org.name, force=True)

	def test_search_and_status_filtering(self):
		"""Test search filter works in conjunction with tab status filter."""
		org = frappe.get_all("CRM Organization", limit=1)[0].name
		res = get_data(
			doctype="CRM Organization",
			filters={"organization_name": ["like", f"%{org}%"]},
			order_by="modified desc",
			default_filters={"status": "Active"},
		)
		self.assertGreaterEqual(res["total_count"], 1)
		names = [r["name"] for r in res["data"]]
		self.assertIn(org, names)

	def test_prospects_and_country_columns(self):
		"""Test Prospects and Country columns replace Annual Revenue and are enriched."""
		from crm.fcrm.doctype.crm_organization.crm_organization import CRMOrganization

		default_data = CRMOrganization.default_list_data()
		col_keys = [c["key"] for c in default_data["columns"]]
		self.assertEqual(
			col_keys,
			["organization_name", "website", "industry", "prospects", "country", "modified"],
		)
		self.assertNotIn("annual_revenue", col_keys)

		res = get_data(doctype="CRM Organization", filters={}, order_by="modified desc", page_length=10)
		self.assertIn("prospects", res["rows"])
		self.assertIn("country", res["rows"])
		self.assertNotIn("annual_revenue", [c["key"] for c in res["columns"]])

		for row in res["data"]:
			self.assertIn("prospects", row)
			self.assertIsInstance(row["prospects"], int)
			self.assertIn("country", row)
			self.assertIsInstance(row["country"], str)

