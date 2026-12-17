import frappe
from frappe.tests import IntegrationTestCase

from crm.api import dashboard, digest, home
from crm.api.dashboard import ui as dashboard_ui
from crm.api.home import ui as home_ui
from crm.fcrm.doctype.crm_dashboard.crm_dashboard import (
	MANAGER_DASHBOARD,
	default_manager_dashboard_layout,
)
from crm.tests.test_home import AGENT, make_user, widget
from crm.tests.test_record_api import AgentApiRules, DeprecatedPathRules

HOME_UI_READS = frozenset(
	{"get_layout", "get_default_layout", "get_brief_count", "get_brief_records", "get_ask_flow"}
)
HOME_UI_WRITES = frozenset(
	{
		"save_layout",
		"reset_layout",
		"save_default_layout",
		"reset_default_layout",
		"set_brief_tab",
		"set_brief_doctype",
		"ask_flow",
	}
)
DASHBOARD_UI_READS = frozenset(
	{
		"get_dashboard",
		"get_dashboard_users",
		"get_chart_options",
		"get_insights_dashboards",
		"has_outgoing_email_account",
	}
)
DASHBOARD_UI_WRITES = frozenset(
	{
		"reset_to_default",
		"customize_insights_dashboard",
		"reset_insights_dashboard",
		"pick_insights_dashboard",
	}
)


class TestHomeApiRules(AgentApiRules, IntegrationTestCase):
	api_module = home
	methods = frozenset({"get_counts", "get_brief", "get_tab", "get_widget"})
	# released paths that page scripts call with POST
	reads_with_post = methods


class TestHomeUiRules(AgentApiRules, IntegrationTestCase):
	api_module = home_ui
	methods = HOME_UI_READS | HOME_UI_WRITES
	reads = HOME_UI_READS


class TestDashboardApiRules(AgentApiRules, IntegrationTestCase):
	api_module = dashboard
	methods = frozenset({"get_chart"})
	reads_with_post = methods


class TestDashboardUiRules(AgentApiRules, IntegrationTestCase):
	api_module = dashboard_ui
	methods = DASHBOARD_UI_READS | DASHBOARD_UI_WRITES
	reads = DASHBOARD_UI_READS


class TestHomeDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = home
	moved = HOME_UI_READS | HOME_UI_WRITES | {"set_landing_page", "set_morning_digest"}


class TestDashboardDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = dashboard
	moved = frozenset(DASHBOARD_UI_WRITES | {"get_dashboard", "get_insights_dashboards"})


class TestDigestDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = digest
	moved = frozenset({"has_outgoing_email_account"})


class TestReadsAreReadOnly(IntegrationTestCase):
	def test_reads_are_read_only(self):
		reads = [
			*(getattr(home, name) for name in TestHomeApiRules.methods),
			*(getattr(home_ui, name) for name in HOME_UI_READS),
			dashboard.get_chart,
			*(getattr(dashboard_ui, name) for name in DASHBOARD_UI_READS),
		]
		for method in reads:
			self.assertTrue(getattr(method, "read_only", False), method.__name__)


class TestWidgetPeriod(IntegrationTestCase):
	def setUp(self):
		frappe.set_user(make_user(AGENT, "Sales User"))

	def tearDown(self):
		frappe.set_user("Administrator")

	def test_every_widget_names_its_window(self):
		data = home.get_widget("won_this_month", period="this_month")
		self.assertEqual(data["period"], "this_month")
		self.assertEqual(data["from_date"], str(frappe.utils.get_first_day(frappe.utils.getdate())))
		self.assertEqual(data["to_date"], frappe.utils.nowdate())

	def test_a_widget_without_a_window_returns_null_dates(self):
		data = home.get_widget("no_next_step")
		self.assertEqual((data["period"], data["from_date"], data["to_date"]), (None, None, None))

	def test_layout_keeps_this_month(self):
		layout = home_ui.save_layout([widget("won_this_month", w=5, h=4, config={"period": "this_month"})])
		self.assertEqual(layout["layout"][0]["config"], {"period": "this_month"})


class TestOldPaths(IntegrationTestCase):
	def tearDown(self):
		frappe.set_user("Administrator")

	def test_old_save_layout_still_takes_json_text(self):
		frappe.set_user(make_user(AGENT, "Sales User"))
		layout = home.save_layout(frappe.as_json([widget("tasks", w=20)]))
		self.assertEqual([item["name"] for item in layout["layout"]], ["tasks"])

	def test_chart_functions_import_from_the_old_module(self):
		from crm.api.dashboard import get_total_leads
		from crm.api.dashboard.charts import get_total_leads as moved

		self.assertIs(get_total_leads, moved)
		self.assertIs(frappe.get_attr("crm.api.dashboard.get_won_deals"), dashboard.charts.get_won_deals)

	def test_insights_helpers_import_from_the_old_module(self):
		from crm.api.dashboard import PICKED_INSIGHTS_DASHBOARD_KEY, can_open_insights_dashboard

		self.assertEqual(PICKED_INSIGHTS_DASHBOARD_KEY, dashboard.insights.PICKED_INSIGHTS_DASHBOARD_KEY)
		self.assertIs(can_open_insights_dashboard, dashboard.insights.can_open_insights_dashboard)
		self.assertFalse(hasattr(dashboard, "no_such_helper"))

	def test_digest_imports_from_the_old_module(self):
		from crm.api.dashboard.digest import send_morning_digests

		self.assertIs(digest.send_morning_digests, send_morning_digests)
		self.assertEqual(digest.OPT_OUT_KEY, "crm_morning_digest")


class TestGetDashboard(IntegrationTestCase):
	def test_a_missing_dashboard_reads_the_default_without_creating_it(self):
		frappe.delete_doc("CRM Dashboard", MANAGER_DASHBOARD, ignore_missing=True, force=True)
		layout = dashboard_ui.get_dashboard()
		names = [item["name"] for item in frappe.parse_json(default_manager_dashboard_layout())]
		self.assertEqual([item["name"] for item in layout], names)
		self.assertFalse(frappe.db.exists("CRM Dashboard", MANAGER_DASHBOARD))

	def test_reset_creates_the_dashboard(self):
		frappe.delete_doc("CRM Dashboard", MANAGER_DASHBOARD, ignore_missing=True, force=True)
		dashboard_ui.reset_to_default()
		self.assertTrue(frappe.db.exists("CRM Dashboard", MANAGER_DASHBOARD))
