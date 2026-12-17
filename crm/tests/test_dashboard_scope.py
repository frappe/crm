from unittest.mock import patch

import frappe
from frappe.utils.nestedset import rebuild_tree

from crm.api import dashboard
from crm.permissions.test_org_hierarchy import make_deal, make_hierarchy_node, make_lead
from crm.tests import CRMTestCase

MANAGER = "crm.manager@example.com"
REP = "crm.user1@example.com"
OTHER = "crm.user2@example.com"
DATES = {"from_date": "2024-01-10", "to_date": "2024-01-12"}


class TestDashboardScope(CRMTestCase):
	def setUp(self):
		self.addCleanup(frappe.set_user, frappe.session.user)
		self.addCleanup(frappe.db.rollback)
		frappe.set_user("crm.admin@example.com")
		with patch.object(frappe.db, "commit"):
			root = make_hierarchy_node(MANAGER, is_group=1)
			make_hierarchy_node(REP, reports_to=root.name)
			rebuild_tree("CRM Sales Hierarchy")
			frappe.db.set_single_value("FCRM Settings", "enable_sales_hierarchy", 1)
			for owner in (MANAGER, REP, OTHER):
				self._record(make_lead(owner), "2024-01-11")
				self._record(make_deal(owner), "2024-01-11")
			self._record(make_lead(REP), "2024-01-09")
			self._record(make_lead(OTHER), "2024-01-09")
		frappe.set_user(MANAGER)

	def _record(self, doc, date):
		frappe.db.set_value(doc.doctype, doc.name, "creation", date, update_modified=False)

	def _chart(self, name="total_leads", user=None):
		return dashboard.get_chart(name, "number_chart", user=user, **DATES)

	def test_dashboard_and_chart_reject_outside_user(self):
		with self.assertRaises(frappe.PermissionError):
			self._chart(user=OTHER)
		with self.assertRaises(frappe.PermissionError):
			dashboard.get_dashboard(user=OTHER, **DATES)

	def test_team_totals_and_previous_period(self):
		chart = self._chart()
		self.assertEqual(chart["value"], 2)
		self.assertEqual(chart["delta"], 100)
		self.assertEqual(self._chart(user=REP)["value"], 1)
		self.assertEqual(self._chart("funnel_conversion")["data"][0]["count"], 2)
		self.assertEqual(self._chart("ongoing_deals")["value"], 2)

	def test_default_dashboard_and_individual_charts(self):
		rows = dashboard.get_dashboard(**DATES)
		totals = {row["name"]: row["data"] for row in rows}
		self.assertEqual(totals["total_leads"]["value"], 2)
		for name in dashboard._CHARTS:
			with self.subTest(name=name):
				self.assertIsInstance(self._chart(name), dict)

	def test_sales_user_sees_only_self(self):
		frappe.set_user(REP)
		self.assertEqual(self._chart(user=OTHER)["value"], 1)
		self.assertEqual(dashboard._dashboard_scope(OTHER), (REP, [REP]))

	def test_unrestricted_manager_keeps_all_records(self):
		frappe.db.set_single_value("FCRM Settings", "enable_sales_hierarchy", 0)
		self.assertEqual(self._chart()["value"], 3)
		self.assertEqual(self._chart(user=OTHER)["value"], 1)

	def test_picker_lists_the_team_even_after_selecting_a_rep(self):
		data = dashboard.get_dashboard(user=REP, include_users=True, **DATES)
		self.assertCountEqual(data["users"], [MANAGER, REP])
		total = next(row for row in data["layout"] if row["name"] == "total_leads")
		self.assertEqual(total["data"]["value"], 1)
