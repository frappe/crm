import frappe
from frappe.tests import IntegrationTestCase

from crm.api import list_view
from crm.api.list_summary import get_base_currency
from crm.fcrm.doctype.crm_deal.test_crm_deal import create_test_deal, create_test_user_without_deal_access
from crm.fcrm.doctype.crm_view_settings.crm_view_settings import create
from crm.tests import load_crm_user_test_records
from crm.tests.test_generic_list_page import DOCTYPE, drop_test_doctype, make_test_doctype, make_voucher
from crm.tests.test_search_sqlite import SALES_USER

TODOS = {"description": ["like", "Summary test%"]}
SUM_DEAL_VALUE = {"function": "sum", "fieldname": "deal_value"}


def make_todo(**values):
	return frappe.get_doc({"doctype": "ToDo", "description": "Summary test", **values}).insert()


def make_deal(organization, deal_value=0, exchange_rate=1, **values):
	deal = create_test_deal(organization=organization, deal_value=deal_value, **values)
	frappe.db.set_value("CRM Deal", deal.name, "exchange_rate", exchange_rate)
	return deal


def deal_statuses():
	return frappe.get_all("CRM Deal Status", pluck="name", order_by="position asc")


class TestSummaryGroups(IntegrationTestCase):
	"""get_summary_view groups records, counts them and totals their values."""

	def setUp(self):
		frappe.set_user("Administrator")

	def tearDown(self):
		frappe.db.rollback()

	def summary(self, doctype, **arguments):
		return list_view.get_summary_view(doctype, **arguments)

	def assertFiltersOpenTheirGroups(self, doctype, filters, result):
		"""Each group's filter lists exactly the group's records, as the UI opens it."""
		fieldname = result["group_field"]["fieldname"]
		for group in result["groups"]:
			listed = list_view.get_list_view(doctype, filters={**filters, fieldname: group["filter"]})
			self.assertEqual(listed["total"], group["count"], group["label"])

	def test_default_groups_by_status_in_its_position_order(self):
		statuses = deal_statuses()
		organization = "Summary Status Org"
		for status in (statuses[2], statuses[0], statuses[2]):
			make_deal(organization, status=status)

		result = self.summary("CRM Deal", filters={"organization": organization})

		self.assertEqual(result["group_field"]["fieldname"], "status")
		self.assertEqual([g["value"] for g in result["groups"]], [statuses[0], statuses[2]])
		self.assertEqual([g["count"] for g in result["groups"]], [1, 2])
		self.assertEqual(result["values"], [])
		self.assertEqual(result["view"]["group_by"], [{"fieldname": "status", "date_unit": None}])

	def test_select_groups_follow_the_options_and_not_set_is_last(self):
		for priority in ("Low", "High", "Low"):
			make_todo(priority=priority)
		make_todo(allocated_to=None)

		by_priority = self.summary("ToDo", filters=TODOS, group_by="priority")
		self.assertEqual([g["value"] for g in by_priority["groups"]], ["High", "Medium", "Low"])

		by_user = self.summary("ToDo", filters=TODOS, group_by="allocated_to")
		not_set = by_user["groups"][-1]
		self.assertEqual(
			(not_set["value"], not_set["is_not_set"], not_set["filter"]), (None, True, ["is", "not set"])
		)
		self.assertEqual(not_set["count"], 4)
		self.assertFiltersOpenTheirGroups("ToDo", TODOS, by_user)

	def test_count_and_sum_with_currency_converted_at_each_record_rate(self):
		organization = "Summary Currency Org"
		make_deal(organization, deal_value=100, exchange_rate=1)
		make_deal(organization, deal_value=200, exchange_rate=2)
		values = [SUM_DEAL_VALUE, {"function": "avg", "fieldname": "deal_value"}]

		result = self.summary("CRM Deal", filters={"organization": organization}, values=values)

		self.assertEqual(result["total"], {"count": 2, "values": [500.0, 250.0]})
		self.assertEqual(sum(g["values"][0] for g in result["groups"]), 500.0)
		self.assertEqual(result["values"][0]["label"], "Sum of Deal Value")
		self.assertEqual(
			(result["values"][0]["currency"], result["values"][0]["is_converted"]),
			(get_base_currency(), True),
		)

	def test_currency_without_the_hook_adds_up_raw(self):
		frappe.get_doc({"doctype": "CRM Lead", "first_name": "Summary Raw", "annual_revenue": 300}).insert()

		result = self.summary(
			"CRM Lead",
			filters={"first_name": "Summary Raw"},
			values=[{"function": "sum", "fieldname": "annual_revenue"}],
		)

		self.assertEqual(result["total"]["values"], [300.0])
		self.assertEqual(
			(result["values"][0]["currency"], result["values"][0]["is_converted"]), (None, False)
		)

	def test_month_and_quarter_buckets(self):
		for day in ("2026-01-15", "2026-02-03", "2026-02-20", "2026-04-01"):
			make_todo(date=day)

		months = self.summary("ToDo", filters=TODOS, group_by="date")
		self.assertEqual(months["group_field"]["date_unit"], "month")
		self.assertEqual(
			[(g["value"], g["count"]) for g in months["groups"]],
			[("2026-01-01", 1), ("2026-02-01", 2), ("2026-04-01", 1)],
		)
		self.assertEqual(months["groups"][1]["filter"], ["between", ["2026-02-01", "2026-02-28"]])
		self.assertFiltersOpenTheirGroups("ToDo", TODOS, months)

		quarters = self.summary("ToDo", filters=TODOS, group_by="date", date_unit="quarter")
		self.assertEqual(
			[(g["label"], g["count"]) for g in quarters["groups"]], [("Q1 2026", 3), ("Q2 2026", 1)]
		)
		self.assertEqual(quarters["groups"][1]["filter"], ["between", ["2026-04-01", "2026-06-30"]])

	def test_weeks_start_on_monday_and_datetime_days_open_their_records(self):
		make_todo(date="2026-12-09")

		weeks = self.summary("ToDo", filters=TODOS, group_by="date", date_unit="week")
		self.assertEqual(weeks["groups"][0]["filter"], ["between", ["2026-12-07", "2026-12-13"]])

		days = self.summary("ToDo", filters=TODOS, group_by="creation", date_unit="day")
		self.assertEqual(days["groups"][0]["value"], frappe.utils.nowdate())
		self.assertFiltersOpenTheirGroups("ToDo", TODOS, days)

	def test_pages_of_groups_with_a_total_over_all_of_them(self):
		organizations = ["Summary Page Org A", "Summary Page Org B", "Summary Page Org C"]
		for organization, count in zip(organizations, (3, 2, 1), strict=True):
			for _ in range(count):
				make_deal(organization, deal_value=10)
		names = frappe.get_all("CRM Organization", {"organization_name": ["in", organizations]}, pluck="name")
		filters = {"organization": ["in", names]}
		arguments = {"filters": filters, "group_by": "organization", "values": [SUM_DEAL_VALUE]}

		first = self.summary("CRM Deal", page_length=2, **arguments)
		self.assertEqual([g["count"] for g in first["groups"]], [3, 2])
		self.assertEqual((first["group_count"], first["has_more"]), (3, True))
		self.assertEqual(first["total"], {"count": 6, "values": [60.0]})

		rest = self.summary("CRM Deal", start=2, page_length=2, **arguments)
		self.assertEqual([g["count"] for g in rest["groups"]], [1])
		self.assertFalse(rest["has_more"])

		ascending = self.summary("CRM Deal", order="value_0 asc", **arguments)
		self.assertEqual([g["count"] for g in ascending["groups"]], [1, 2, 3])
		self.assertEqual(len(self.summary("CRM Deal", page_length=500, **arguments)["groups"]), 3)

	def test_values_fields_and_order_are_checked(self):
		too_many = [SUM_DEAL_VALUE] * 5
		wrong = (
			{"values": too_many},
			{"values": [{"function": "median", "fieldname": "deal_value"}]},
			{"values": [{"function": "sum", "fieldname": "status"}]},
			{"values": [{"function": "sum", "fieldname": "no_such_field"}]},
			{"group_by": "lost_notes"},
			{"group_by": "no_such_field"},
			{"order": "status asc"},
			{"order": "value_1 desc", "values": [SUM_DEAL_VALUE]},
		)
		for arguments in wrong:
			with self.assertRaises(frappe.ValidationError, msg=str(arguments)):
				self.summary("CRM Deal", **arguments)
		with self.assertRaises(frappe.FrappeTypeError):
			self.summary("CRM Deal", group_by="closed_date", date_unit="decade")

	def test_a_count_value_adds_nothing(self):
		result = self.summary("CRM Deal", values=[{"function": "count"}, SUM_DEAL_VALUE])
		self.assertEqual(result["view"]["values"], [SUM_DEAL_VALUE])

	def test_user_who_cannot_read_gets_permission_error(self):
		frappe.set_user(create_test_user_without_deal_access())
		with self.assertRaises(frappe.PermissionError):
			self.summary("CRM Deal")

	def test_reads_do_not_write(self):
		writes = frappe.db.transaction_writes
		self.summary("CRM Deal", values=[SUM_DEAL_VALUE], group_by="closed_date")
		self.assertEqual(frappe.db.transaction_writes, writes)


class TestSavedSummaryViews(IntegrationTestCase):
	"""A summary view keeps its setup in group_by_settings, and each view method keeps to its type."""

	def setUp(self):
		frappe.set_user("Administrator")

	def tearDown(self):
		frappe.db.rollback()

	def make_view(self, label, view_type, settings, doctype="CRM Deal", **values):
		return create(
			{"label": label, "doctype": doctype, "type": view_type, "group_by_settings": settings, **values}
		)

	def test_saved_summary_view_round_trip(self):
		settings = {
			"group_by": [{"fieldname": "closed_date", "date_unit": "quarter"}],
			"values": [SUM_DEAL_VALUE],
			"order": "count desc",
		}
		view = self.make_view("Summary round trip", "summary", settings, filters={"status": "Won"})

		result = list_view.get_summary_view("CRM Deal", view_name=view.name)

		self.assertEqual(
			result["view"], {"name": view.name, "type": "summary", "filters": {"status": "Won"}, **settings}
		)
		self.assertEqual(result["group_field"]["date_unit"], "quarter")

		month = list_view.get_summary_view("CRM Deal", view_name=view.name, date_unit="month")
		self.assertEqual(month["view"]["group_by"], [{"fieldname": "closed_date", "date_unit": "month"}])
		self.assertIsNone(
			list_view.get_summary_view("CRM Deal", view_name=view.name, order="")["view"]["order"]
		)

	def test_saved_summary_view_keeps_its_column_widths(self):
		settings = {"group_by": [{"fieldname": "status"}], "widths": {"label": "320px", "count": "120px"}}
		view = self.make_view("Summary widths", "summary", settings)

		saved = frappe.parse_json(frappe.db.get_value("CRM View Settings", view.name, "group_by_settings"))
		self.assertEqual(saved["widths"], settings["widths"])

	def test_saving_a_summary_view_checks_its_setup(self):
		with self.assertRaises(frappe.ValidationError):
			self.make_view("Summary bad", "summary", {"group_by": [{"fieldname": "no_such_field"}]})

	def test_each_method_refuses_the_other_view_types(self):
		summary = self.make_view("Summary only", "summary", None)
		listing = self.make_view("List only", "list", None)

		with self.assertRaisesRegex(frappe.ValidationError, "get_summary_view"):
			list_view.get_list_view("CRM Deal", view_name=summary.name)
		with self.assertRaisesRegex(frappe.ValidationError, "get_summary_view"):
			list_view.get_kanban_view("CRM Deal", view_name=summary.name)
		with self.assertRaisesRegex(frappe.ValidationError, "get_list_view"):
			list_view.get_summary_view("CRM Deal", view_name=listing.name)

	def test_standard_summary_view_is_labelled_summary(self):
		from crm.fcrm.doctype.crm_view_settings.crm_view_settings import create_or_update_standard_view

		# a user who opened the Summary view already has one, which keeps its own label
		frappe.db.delete(
			"CRM View Settings",
			{"dt": "CRM Deal", "type": "summary", "is_standard": 1, "user": frappe.session.user},
		)
		view = create_or_update_standard_view({"doctype": "CRM Deal", "type": "summary"})
		self.assertEqual(view.label, "Summary")


class TestKanbanColumnTotals(IntegrationTestCase):
	"""get_kanban_view totals a value over every record of each column."""

	def setUp(self):
		frappe.set_user("Administrator")
		self.statuses = deal_statuses()[:2]
		self.organization = "Kanban Total Org"
		make_deal(self.organization, deal_value=100, exchange_rate=1, status=self.statuses[0])
		make_deal(self.organization, deal_value=200, exchange_rate=2, status=self.statuses[0])
		make_deal(self.organization, deal_value=50, exchange_rate=1, status=self.statuses[1])
		self.filters = {
			"organization": frappe.db.get_value("CRM Organization", {"organization_name": self.organization})
		}

	def tearDown(self):
		frappe.db.rollback()

	def test_column_total_covers_records_past_the_page(self):
		columns = [{"name": self.statuses[0], "page_length": 1}, {"name": self.statuses[1]}]

		result = list_view.get_kanban_view(
			"CRM Deal", filters=self.filters, kanban_columns=columns, column_total=SUM_DEAL_VALUE
		)

		first, second = result["columns"]
		self.assertEqual((first["count"], first["total"], first["column_total"]), (1, 2, 500.0))
		self.assertEqual(second["column_total"], 50.0)
		self.assertEqual(result["column_total"]["currency"], get_base_currency())
		self.assertEqual(result["view"]["column_total"], SUM_DEAL_VALUE)

	def test_saved_kanban_view_keeps_its_column_total(self):
		view = create(
			{
				"label": "Kanban with totals",
				"doctype": "CRM Deal",
				"type": "kanban",
				"column_field": "status",
				"filters": self.filters,
				"group_by_settings": {"column_total": SUM_DEAL_VALUE},
			}
		)

		result = list_view.get_kanban_view("CRM Deal", view_name=view.name)

		totals = {column["name"]: column["column_total"] for column in result["columns"]}
		self.assertEqual(totals[self.statuses[0]], 500.0)

	def test_empty_column_total_overrides_the_saved_one(self):
		view = create(
			{
				"label": "Kanban total cleared",
				"doctype": "CRM Deal",
				"type": "kanban",
				"column_field": "status",
				"filters": self.filters,
				"group_by_settings": {"column_total": SUM_DEAL_VALUE},
			}
		)

		result = list_view.get_kanban_view("CRM Deal", view_name=view.name, column_total={})

		self.assertIsNone(result["column_total"])
		self.assertTrue(all(column["column_total"] is None for column in result["columns"]))

	def test_saved_column_total_must_be_a_number_field(self):
		with self.assertRaises(frappe.ValidationError):
			create(
				{
					"label": "Kanban total of text",
					"doctype": "CRM Deal",
					"type": "kanban",
					"group_by_settings": {"column_total": {"function": "sum", "fieldname": "organization"}},
				}
			)

	def test_deprecated_get_data_totals_each_kanban_column(self):
		from crm.api.doc import get_data

		result = get_data(
			doctype="CRM Deal",
			filters=self.filters,
			order_by="modified desc",
			column_field="status",
			kanban_columns=[{"name": self.statuses[0], "page_length": 1}, {"name": self.statuses[1]}],
			view={"view_type": "kanban", "group_by_settings": {"column_total": SUM_DEAL_VALUE}},
		)

		totals = {column["column"]["name"]: column["column_total"] for column in result["data"]}
		self.assertEqual((totals[self.statuses[0]], totals[self.statuses[1]]), (500.0, 50.0))
		self.assertEqual(result["column_total"]["fieldname"], "deal_value")

	def test_no_column_total_gives_none(self):
		result = list_view.get_kanban_view("CRM Deal", filters=self.filters)
		self.assertIsNone(result["column_total"])
		self.assertTrue(all(column["column_total"] is None for column in result["columns"]))

	def test_column_total_must_be_a_value(self):
		with self.assertRaises(frappe.ValidationError):
			list_view.get_kanban_view("CRM Deal", column_total={"function": "count"})


class TestSummaryUserPermissions(IntegrationTestCase):
	"""User permissions narrow the groups and the total."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		load_crm_user_test_records()
		make_test_doctype()

	@classmethod
	def tearDownClass(cls):
		drop_test_doctype()
		super().tearDownClass()

	def setUp(self):
		frappe.set_user("Administrator")
		self.addCleanup(frappe.set_user, "Administrator")

	def tearDown(self):
		frappe.db.rollback()

	def test_user_permissions_narrow_groups_and_total(self):
		allowed = make_voucher("Summary allowed", kind="Small")
		make_voucher("Summary hidden", kind="Large")
		make_voucher("Summary hidden too", kind="Small")
		frappe.get_doc(
			{"doctype": "User Permission", "user": SALES_USER, "allow": DOCTYPE, "for_value": allowed}
		).insert()

		full = list_view.get_summary_view(DOCTYPE, group_by="kind")
		self.assertEqual([(g["value"], g["count"]) for g in full["groups"]], [("Small", 2), ("Large", 1)])

		frappe.set_user(SALES_USER)
		narrowed = list_view.get_summary_view(DOCTYPE, group_by="kind")
		self.assertEqual([(g["value"], g["count"]) for g in narrowed["groups"]], [("Small", 1)])
		self.assertEqual((narrowed["total"]["count"], narrowed["group_count"]), (1, 1))
