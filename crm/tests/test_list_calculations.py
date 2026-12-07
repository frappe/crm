import datetime

import frappe
from frappe.custom.doctype.property_setter.property_setter import make_property_setter
from frappe.permissions import add_permission
from frappe.tests import IntegrationTestCase
from frappe.utils import get_datetime

from crm.api import list_calculations, list_view
from crm.fcrm.doctype.crm_deal.test_crm_deal import create_test_deal, create_test_user_without_deal_access
from crm.tests import load_crm_user_test_records
from crm.tests.test_search_sqlite import SALES_USER

MANAGER = "crm.manager@example.com"
MARKER = "List calculations test"
FILTERS = {"next_step": MARKER}


def calculate(calculations, filters=None, **kwargs):
	return list_view.get_list_calculations("CRM Deal", calculations, filters or FILTERS, **kwargs)


class TestListCalculations(IntegrationTestCase):
	"""Calculations run over every record the list shows for the same filters."""

	def setUp(self):
		frappe.set_user("Administrator")
		load_crm_user_test_records()
		self.deals = [
			make_deal(
				"Calc Org A",
				annual_revenue=100,
				probability=10,
				website="a.example.com",
				expected_closure_date="2026-01-10",
			),
			make_deal(
				"Calc Org B",
				annual_revenue=300,
				expected_closure_date="2026-03-05",
			),
			make_deal("Calc Org A", website="c.example.com"),
		]

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()
		frappe.clear_cache(doctype="CRM Deal")

	def test_every_field_counts_empty_and_filled(self):
		self.assertEqual(
			calculate(
				{
					"name": "count",
					"website": "filled",
					"annual_revenue": "empty",
					"expected_closure_date": "percent_filled",
				}
			),
			{"name": 3, "website": 2, "annual_revenue": 1, "expected_closure_date": 66.7},
		)

	def test_empty_follows_the_is_not_set_filter(self):
		for fieldname in ("website", "annual_revenue", "expected_closure_date", "probability"):
			empty = calculate({fieldname: "empty"})[fieldname]
			not_set = frappe.db.count("CRM Deal", {**FILTERS, fieldname: ["is", "not set"]})
			self.assertEqual(empty, not_set, fieldname)

	def test_number_fields_sum_average_min_and_max(self):
		self.assertEqual(calculate({"annual_revenue": "sum"}), {"annual_revenue": 400})
		self.assertAlmostEqual(calculate({"annual_revenue": "average"})["annual_revenue"], 400 / 3, places=2)
		self.assertEqual(calculate({"annual_revenue": "min"}), {"annual_revenue": 0})
		self.assertEqual(calculate({"probability": "max"}), {"probability": 10})
		self.assertEqual(calculate({"first_response_time": "sum"}), {"first_response_time": 0})

	def test_date_fields_earliest_and_latest(self):
		result = calculate({"expected_closure_date": "earliest", "creation": "latest"})
		self.assertEqual(result["expected_closure_date"], datetime.date(2026, 1, 10))
		self.assertEqual(result["creation"], max(get_datetime(deal.creation) for deal in self.deals))
		self.assertEqual(
			calculate({"expected_closure_date": "latest"}),
			{"expected_closure_date": datetime.date(2026, 3, 5)},
		)

	def test_filters_narrow_the_records(self):
		filters = {**FILTERS, "annual_revenue": [">", 50]}
		self.assertEqual(
			calculate({"name": "count", "annual_revenue": "sum"}, filters), {"name": 2, "annual_revenue": 400}
		)

	def test_no_matching_record(self):
		filters = {"next_step": "No such step"}
		self.assertEqual(
			calculate(
				{
					"name": "count",
					"annual_revenue": "sum",
					"probability": "average",
					"website": "percent_filled",
				},
				filters,
			),
			{"name": 0, "annual_revenue": 0, "probability": None, "website": None},
		)

	def test_matches_the_list_total_for_a_sales_user(self):
		frappe.set_user(SALES_USER)
		filters = {**FILTERS, "deal_owner": "@me"}
		total = list_view.get_list_view("CRM Deal", filters=filters)["total"]
		self.assertEqual(calculate({"name": "count"}, filters), {"name": total})
		self.assertEqual(total, 3)

	def test_user_permissions_apply(self):
		# the deals are shared with their owner, and a shared record skips user permissions
		allowed = frappe.db.get_value("CRM Organization", {"organization_name": "Calc Org A"})
		frappe.get_doc(
			doctype="User Permission", user=MANAGER, allow="CRM Organization", for_value=allowed
		).insert()
		frappe.set_user(MANAGER)

		total = list_view.get_list_view("CRM Deal", filters=FILTERS)["total"]
		result = calculate({"name": "count", "annual_revenue": "sum"})
		self.assertEqual(result, {"name": 2, "annual_revenue": 100})
		self.assertEqual(result["name"], total)

	def test_saved_view_gives_filters_and_calculations(self):
		view = frappe.get_doc(
			doctype="CRM View Settings",
			label="Calc view",
			dt="CRM Deal",
			type="list",
			user="Administrator",
			filters=frappe.as_json(FILTERS),
			calculations=frappe.as_json({"annual_revenue": "sum"}),
		).insert()
		self.assertEqual(
			list_view.get_list_calculations("CRM Deal", view_name=view.name), {"annual_revenue": 400}
		)
		self.assertEqual(
			list_view.get_list_calculations("CRM Deal", {"name": "count"}, view_name=view.name), {"name": 3}
		)

	def test_rejects_fields_the_doctype_cannot_calculate(self):
		for fieldname in ("no_such_field", "contacts", "annual_revenue`) or 1=1 --", "_assign"):
			with self.assertRaises(frappe.ValidationError, msg=fieldname):
				calculate({fieldname: "count"})

	def test_rejects_keys_the_fieldtype_does_not_offer(self):
		for fieldname, key in (
			("website", "sum"),
			("annual_revenue", "earliest"),
			("expected_closure_date", "average"),
			("annual_revenue", "median"),
		):
			with self.assertRaises(frappe.ValidationError, msg=f"{fieldname} {key}"):
				calculate({fieldname: key})

	def test_caps_the_number_of_calculations(self):
		too_many = {f"field_{i}": "count" for i in range(list_calculations.MAX_CALCULATIONS + 1)}
		with self.assertRaises(frappe.ValidationError):
			calculate(too_many)

	def test_needs_read_permission(self):
		frappe.set_user(create_test_user_without_deal_access())
		with self.assertRaises(frappe.PermissionError):
			calculate({"name": "count"})

	def test_needs_read_access_to_the_field_permlevel(self):
		make_property_setter("CRM Deal", "annual_revenue", "permlevel", 1, "Int")
		add_permission("CRM Deal", "System Manager", 1)
		frappe.clear_cache(doctype="CRM Deal")
		self.assertEqual(calculate({"annual_revenue": "sum"}), {"annual_revenue": 400})

		frappe.set_user(SALES_USER)
		self.assertEqual(calculate({"website": "filled"}, {**FILTERS, "deal_owner": "@me"}), {"website": 2})
		with self.assertRaises(frappe.PermissionError):
			calculate({"annual_revenue": "sum"})

	def test_offers_keys_by_fieldtype(self):
		common = ("count", "empty", "filled", "percent_filled")
		self.assertEqual(list_calculations.get_calculation_keys("Data"), common)
		self.assertEqual(
			list_calculations.get_calculation_keys("Currency"), (*common, "sum", "average", "min", "max")
		)
		self.assertEqual(list_calculations.get_calculation_keys("Datetime"), (*common, "earliest", "latest"))


def make_deal(organization, **values):
	return create_test_deal(organization=organization, deal_owner=SALES_USER, next_step=MARKER, **values)
