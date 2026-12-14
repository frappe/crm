from unittest.mock import patch

import frappe
from frappe.desk.form.assign_to import add as assign_add
from frappe.model.document import get_controller
from frappe.tests import IntegrationTestCase

from crm.api import lists as list_api
from crm.api.lists import breakdown
from crm.fcrm.doctype.crm_deal.test_crm_deal import create_test_deal
from crm.tests import load_crm_user_test_records
from crm.tests.test_search_sqlite import OTHER_SALES_USER, SALES_USER

ORGANIZATION = "Breakdown Test Org"
COUNT = {"function": "count"}
SUM = {"function": "sum", "fieldname": "deal_value"}
DEALS = (("Qualification", 100), ("Qualification", 300), ("Won", 1000), ("Negotiation", 50))


class BreakdownTestCase(IntegrationTestCase):
	def setUp(self):
		load_crm_user_test_records()
		frappe.set_user("Administrator")
		self.addCleanup(frappe.set_user, "Administrator")
		self.deals = [
			create_test_deal(organization=ORGANIZATION, status=status, deal_value=value)
			for status, value in DEALS
		]
		self.filters = {"organization": self.deals[0].organization}

	def tearDown(self):
		frappe.db.rollback()

	def get_breakdown(self, group_by=("status",), aggregates=(COUNT, SUM), **kwargs):
		kwargs.setdefault("filters", self.filters)
		return list_api.get_breakdown("CRM Deal", list(group_by), list(aggregates), **kwargs)


class TestBreakdownRows(BreakdownTestCase):
	"""Rows, keys and totals match the same aggregates read through frappe.get_list."""

	def test_rows_match_get_list(self):
		aggregates = [
			COUNT,
			SUM,
			*({"function": f, "fieldname": "deal_value"} for f in ("avg", "min", "max")),
		]
		rows = self.get_breakdown(aggregates=aggregates, order_by="status asc")["rows"]
		expected = frappe.get_list(
			"CRM Deal",
			filters=self.filters,
			fields=[
				"status",
				{"COUNT": "name", "as": "count"},
				*({f.upper(): "deal_value", "as": f"{f}_deal_value"} for f in ("sum", "avg", "min", "max")),
			],
			group_by="status",
			order_by="status asc",
		)
		self.assertEqual(rows, expected)
		self.assertEqual(rows[1], {**rows[1], "status": "Qualification", "count": 2, "sum_deal_value": 400})

	def test_default_order_is_the_first_aggregate_largest_first(self):
		rows = self.get_breakdown(aggregates=[SUM, COUNT])["rows"]
		self.assertEqual([row["status"] for row in rows], ["Won", "Qualification", "Negotiation"])

	def test_order_by_a_key_then_the_group_fields(self):
		rows = self.get_breakdown(order_by="count asc")["rows"]
		self.assertEqual([row["status"] for row in rows], ["Negotiation", "Won", "Qualification"])

	def test_groups_by_more_than_one_field(self):
		rows = self.get_breakdown(group_by=["status", "organization"], aggregates=[COUNT])["rows"]
		self.assertEqual(
			rows[0], {"status": "Qualification", "organization": self.filters["organization"], "count": 2}
		)

	def test_no_aggregates_gives_the_groups_alone(self):
		result = self.get_breakdown(aggregates=[], with_totals=True)
		self.assertEqual([row["status"] for row in result["rows"]], ["Negotiation", "Qualification", "Won"])
		self.assertEqual(result["totals"], {})

	def test_totals_cover_every_record_ungrouped(self):
		avg = {"function": "avg", "fieldname": "deal_value"}
		result = self.get_breakdown(aggregates=[COUNT, SUM, avg], with_totals=True, page_length=1)
		self.assertEqual(result["totals"], {"count": 4, "sum_deal_value": 1450, "avg_deal_value": 362.5})
		self.assertIsNone(self.get_breakdown()["totals"])

	def test_me_in_filters_is_the_session_user(self):
		rows = self.get_breakdown(filters={**self.filters, "owner": "@me"}, aggregates=[COUNT])["rows"]
		self.assertEqual(sum(row["count"] for row in rows), 4)

	def test_groups_by_assignee_count_a_record_under_each(self):
		for user in (SALES_USER, OTHER_SALES_USER):
			assign_add({"assign_to": [user], "doctype": "CRM Deal", "name": self.deals[0].name})
		rows = self.get_breakdown(group_by=["_assign"], aggregates=[COUNT, SUM], order_by="_assign asc")[
			"rows"
		]
		by_user = {row["_assign"]: (row["count"], row["sum_deal_value"]) for row in rows}
		self.assertEqual(by_user[SALES_USER], (1, 100))
		self.assertEqual(by_user[OTHER_SALES_USER], (1, 100))
		self.assertEqual(by_user[None], (3, 1350))

	def test_reads_do_not_write(self):
		writes = frappe.db.transaction_writes
		self.get_breakdown(with_totals=True)
		self.assertEqual(frappe.db.transaction_writes, writes)


class TestBreakdownBounds(BreakdownTestCase):
	"""Pages are bounded, and the group count stops at a cap."""

	def test_pages_follow_each_other(self):
		first = self.get_breakdown(page_length=2)
		second = self.get_breakdown(page_length=2, start=2)
		self.assertEqual(len(first["rows"]), 2)
		self.assertTrue(first["has_more"])
		self.assertEqual(len(second["rows"]), 1)
		self.assertFalse(second["has_more"])
		statuses = [row["status"] for row in first["rows"] + second["rows"]]
		self.assertEqual(sorted(statuses), ["Negotiation", "Qualification", "Won"])

	def test_page_length_is_bounded(self):
		with patch.object(breakdown, "MAX_PAGE_LENGTH", 2):
			result = self.get_breakdown(page_length=100_000)
		self.assertEqual(len(result["rows"]), 2)
		self.assertTrue(result["has_more"])
		self.assertEqual(len(self.get_breakdown(page_length=0)["rows"]), 1)

	def test_group_count_stops_at_the_cap(self):
		self.assertEqual(self.get_breakdown()["total_count"], 3)
		self.assertFalse(self.get_breakdown()["total_capped"])
		with patch.object(breakdown, "MAX_GROUP_COUNT", 2):
			result = self.get_breakdown()
		self.assertEqual((result["total_count"], result["total_capped"]), (2, True))
		with patch.object(breakdown, "MAX_GROUP_COUNT", 3):
			result = self.get_breakdown()
		self.assertEqual((result["total_count"], result["total_capped"]), (3, False))


class TestBreakdownChecks(BreakdownTestCase):
	"""Fields, aggregates and the sort are checked against the doctype's meta."""

	def assert_rejected(self, **kwargs):
		with self.assertRaises(frappe.ValidationError):
			self.get_breakdown(**kwargs)

	def test_group_fields_must_be_groupable(self):
		self.assert_rejected(group_by=[])
		self.assert_rejected(group_by=["no_such_field"])
		self.assert_rejected(group_by=["lost_notes"])
		self.assert_rejected(group_by=["status", "status"])
		self.assert_rejected(
			group_by=["status", "deal_owner", "organization", "owner", "modified_by", "docstatus"]
		)

	def test_aggregates_must_fit_their_field(self):
		self.assert_rejected(aggregates=[{"function": "median", "fieldname": "deal_value"}])
		self.assert_rejected(aggregates=[{"function": "sum", "fieldname": "status"}])
		self.assert_rejected(aggregates=[{"function": "sum", "fieldname": "close_date"}])
		self.assert_rejected(aggregates=[{"function": "sum"}])
		self.assert_rejected(aggregates=[COUNT, COUNT])
		self.assert_rejected(aggregates=[COUNT] * 11)
		rows = self.get_breakdown(aggregates=[{"function": "max", "fieldname": "creation"}])["rows"]
		self.assertIn("max_creation", rows[0])

	def test_order_by_must_name_a_column(self):
		self.assert_rejected(order_by="deal_value desc")
		self.assert_rejected(order_by="count sideways")
		self.assert_rejected(order_by="count desc; drop table x")


class TestBreakdownPermissions(BreakdownTestCase):
	"""Only records and fields the user can read are counted."""

	def test_needs_read_permission_on_the_doctype(self):
		frappe.set_user("Guest")
		with self.assertRaises(frappe.PermissionError):
			self.get_breakdown()

	def test_counts_only_the_records_the_user_can_read(self):
		filters = {"description": ["like", "Breakdown test%"]}
		frappe.get_doc(doctype="ToDo", description="Breakdown test admin").insert()
		frappe.set_user(SALES_USER)
		frappe.get_doc(doctype="ToDo", description="Breakdown test own").insert()
		result = list_api.get_breakdown("ToDo", ["status"], [COUNT], filters, with_totals=True)
		self.assertEqual(result["totals"], {"count": 1})

	def test_throws_on_a_field_the_user_cannot_read(self):
		with patch.object(breakdown, "get_permitted_fields", return_value=["name", "status"]):
			with self.assertRaises(frappe.PermissionError):
				self.get_breakdown()
			with self.assertRaises(frappe.PermissionError):
				self.get_breakdown(group_by=["deal_owner"], aggregates=[COUNT])
			self.assertEqual(len(self.get_breakdown(aggregates=[COUNT])["rows"]), 3)

	def test_goes_through_the_get_list_hook(self):
		def without_negotiation(query):
			return query.where(frappe.qb.DocType("CRM Deal").status != "Negotiation")

		with patch.object(
			get_controller("CRM Deal"), "get_list", staticmethod(without_negotiation), create=True
		):
			result = self.get_breakdown(with_totals=True)
		self.assertEqual([row["status"] for row in result["rows"]], ["Qualification", "Won"])
		self.assertEqual(result["totals"]["count"], 3)


class TestBreakdownContract(BreakdownTestCase):
	"""The response keys and types are frozen: agents and the Breakdown dialog read them."""

	def test_response_shape(self):
		result = self.get_breakdown(with_totals=True)
		self.assertEqual(set(result), {"rows", "has_more", "total_count", "total_capped", "totals"})
		self.assertIsInstance(result["rows"], list)
		self.assertIsInstance(result["has_more"], bool)
		self.assertIsInstance(result["total_count"], int)
		self.assertIsInstance(result["total_capped"], bool)
		self.assertEqual(set(result["totals"]), {"count", "sum_deal_value"})
		for row in result["rows"]:
			self.assertEqual(set(row), {"status", "count", "sum_deal_value"})
			self.assertIsInstance(row["count"], int)
