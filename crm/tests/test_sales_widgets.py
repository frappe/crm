import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import add_days, get_datetime, getdate, now_datetime

from crm.api.dashboard.charts import get_forecasted_revenue
from crm.api.home import get_widget_data
from crm.tests.test_home import AGENT, MANAGER
from crm.tests.test_home_widgets import HomeWidgetTestCase, status
from crm.tests.test_team_widgets import BOSS, OUTSIDER, TeamWidgetTestCase


class SalesWidgetTestCase(HomeWidgetTestCase):
	def setUp(self):
		super().setUp()
		self.won = status("CRM Deal Status", "Won")
		self.lost = status("CRM Deal Status", "Lost")

	def deal(self, value=0, **kwargs):
		return super().deal(deal_value=value, exchange_rate=1, **kwargs)

	def closed(self, value, status, **kwargs):
		deal = frappe.get_doc("CRM Deal", self.deal(value, **kwargs))
		deal.flags.ignore_mandatory = True
		deal.status = status
		if status == self.lost:
			deal.lost_reason, deal.lost_notes = "Other", "Went quiet"
		deal.save()
		return deal

	def widget(self, name, user=AGENT):
		return get_widget_data(name, user=user)


class TestWon(SalesWidgetTestCase):
	def won_days_ago(self, value, days):
		deal = self.closed(value, self.won)
		frappe.db.set_value("CRM Deal", deal.name, "closed_date", add_days(getdate(), -days))

	def test_value_won_in_the_period_against_the_one_before(self):
		self.closed(300, self.won)
		self.closed(500, self.lost)
		self.won_days_ago(100, 40)
		self.won_days_ago(900, 70)

		data = self.widget("won_this_month")
		self.assertEqual(data["value"], 300)
		self.assertEqual(data["delta"], 200)
		self.assertEqual(len(data["sparkline"]), 30)
		self.assertEqual(data["sparkline"][-1], 300)

	def test_count_is_the_deals_won_in_the_period(self):
		self.closed(300, self.won)
		self.closed(200, self.won)
		self.closed(500, self.lost)
		self.won_days_ago(100, 40)

		self.assertEqual(self.widget("won_this_month")["count"], 2)

	def test_period_sets_the_window(self):
		self.closed(300, self.won)
		self.won_days_ago(100, 10)

		data = get_widget_data("won_this_month", user=AGENT, period="last_week")
		self.assertEqual(len(data["sparkline"]), 7)
		self.assertEqual(data["delta"], 200)

	def test_unknown_period_is_rejected(self):
		with self.assertRaises(frappe.ValidationError):
			get_widget_data("won_this_month", user=AGENT, period="yesterday")

	def test_this_month_counts_the_calendar_month_so_far(self):
		with IntegrationTestCase.freeze_time(get_datetime("2026-11-15 12:00:00")):
			for value, closed_date in ((300, "2026-11-01"), (100, "2026-10-31"), (900, "2026-10-01")):
				deal = self.closed(value, self.won)
				frappe.db.set_value("CRM Deal", deal.name, "closed_date", closed_date)

			data = get_widget_data("won_this_month", user=AGENT, period="this_month")

		self.assertEqual((data["value"], data["count"]), (300, 1))
		self.assertEqual(len(data["sparkline"]), 15)
		# against the 15 days before the month: Oct 17 to Oct 31
		self.assertEqual(data["delta"], 200)
		self.assertEqual(
			(data["period"], data["from_date"], data["to_date"]), ("this_month", "2026-11-01", "2026-11-15")
		)

	def test_default_period_is_the_last_30_days(self):
		data = self.widget("won_this_month")
		self.assertEqual(data["period"], "last_month")
		self.assertEqual(data["from_date"], str(add_days(getdate(), -29)))
		self.assertEqual(data["to_date"], str(getdate()))


class TestExpectedRevenue(SalesWidgetTestCase):
	def setUp(self):
		super().setUp()
		frappe.db.set_single_value("FCRM Settings", "enable_forecasting", 1)
		self.probability = frappe.db.get_value("CRM Deal Status", self.open_deal, "probability") / 100

	def forecast(self, expected, **kwargs):
		return HomeWidgetTestCase.deal(
			self,
			expected_deal_value=expected,
			expected_closure_date=add_days(getdate(), 30),
			exchange_rate=1,
			**kwargs,
		)

	def entered_days_ago(self, deal: str, days: int):
		frappe.db.set_value(
			"CRM Status Change Log",
			{"parent": deal, "parenttype": "CRM Deal"},
			"from_date",
			add_days(now_datetime(), -days),
		)

	def test_needs_forecasting(self):
		frappe.db.set_single_value("FCRM Settings", "enable_forecasting", 0)
		self.assertFalse(self.widget("expected_revenue")["forecasting"])

	def test_weights_expected_value_by_stage_probability(self):
		self.forecast(400)
		self.forecast(700, deal_owner=MANAGER)

		data = self.widget("expected_revenue")
		self.assertAlmostEqual(data["value"], 400 * self.probability)
		self.assertEqual(data["sparkline"][-1], data["value"])

	def test_compares_with_the_start_of_the_period(self):
		self.entered_days_ago(self.forecast(1000), 35)
		self.forecast(500)

		data = self.widget("expected_revenue")
		self.assertAlmostEqual(data["sparkline"][0], 1000 * self.probability)
		self.assertAlmostEqual(data["delta"], 50)

	def test_counts_a_deal_that_just_entered_its_stage_west_of_utc(self):
		# freeze_time keeps the server clock in UTC, as on most servers, while the site runs 5 hours behind
		with (
			self.change_settings("System Settings", time_zone="America/New_York"),
			self.freeze_time("2026-01-15 10:00:00"),
		):
			self.forecast(400)
			self.assertAlmostEqual(self.widget("expected_revenue")["value"], 400 * self.probability)

	def test_manager_counts_every_open_deal(self):
		before = self.widget("expected_revenue", MANAGER)["value"]
		self.forecast(400)
		self.forecast(700, deal_owner=MANAGER)
		after = self.widget("expected_revenue", MANAGER)["value"]
		self.assertAlmostEqual(after, before + 1100 * self.probability)


class TestTopOpenDeals(SalesWidgetTestCase):
	def test_biggest_open_deals_first(self):
		small = self.deal(100)
		big = self.deal(900)
		self.deal(0)
		self.closed(5000, self.won)

		rows = self.widget("top_open_deals")["rows"]
		self.assertEqual([row["name"] for row in rows], [big, small])


class TestForecast(SalesWidgetTestCase):
	def test_lost_deals_forecast_nothing(self):
		month = add_days(getdate(), 40)
		key = getdate(month).strftime("%Y-%m-01")
		lost = self.closed(0, self.lost, expected_closure_date=month)
		frappe.db.set_value("CRM Deal", lost.name, {"expected_deal_value": 1000, "probability": 50})

		rows = {row["month"]: row for row in get_forecasted_revenue(user=AGENT)["data"]}
		self.assertIn(key, rows)
		self.assertIn(rows[key]["forecasted"], ("", 0))


class TestWonByTeam(SalesWidgetTestCase, TeamWidgetTestCase):
	def test_a_manager_in_the_hierarchy_counts_only_their_team(self):
		self.closed(100, self.won, deal_owner=OUTSIDER)
		self.assertEqual(self.widget("won_this_month", MANAGER)["value"], 0)
		self.closed(100, self.won, deal_owner=AGENT)
		self.assertGreater(self.widget("won_this_month", MANAGER)["value"], 0)

	def test_a_manager_outside_the_hierarchy_counts_everyone(self):
		self.closed(100, self.won, deal_owner=OUTSIDER)
		self.assertGreater(self.widget("won_this_month", BOSS)["value"], 0)

	def test_expected_revenue_counts_only_the_team(self):
		frappe.db.set_single_value("FCRM Settings", "enable_forecasting", 1)
		probability = frappe.db.get_value("CRM Deal Status", self.open_deal, "probability") / 100

		def expected_revenue():
			return self.widget("expected_revenue", MANAGER)["value"]

		def forecast(owner):
			self.deal(
				deal_owner=owner, expected_deal_value=1000, expected_closure_date=add_days(getdate(), 30)
			)

		before = expected_revenue()
		forecast(OUTSIDER)
		self.assertAlmostEqual(expected_revenue(), before)
		forecast(AGENT)
		self.assertAlmostEqual(expected_revenue(), before + 1000 * probability)

	def test_funnel_counts_only_the_team(self):
		def leads(user=MANAGER):
			rows = self.widget("funnel_conversion", user)["rows"]
			return {row["stage"]: row["count"] for row in rows}.get("Leads", 0)

		before = leads()
		self.lead(lead_owner=OUTSIDER)
		self.assertEqual(leads(), before)
		self.lead(lead_owner=AGENT)
		self.assertEqual(leads(), before + 1)

	def test_top_open_deals_leave_out_deals_outside_the_team(self):
		outside = self.deal(10**9, deal_owner=OUTSIDER)
		mine = self.deal(100, deal_owner=MANAGER)
		team = [row["name"] for row in self.widget("top_open_deals", MANAGER)["rows"]]
		self.assertIn(mine, team)
		self.assertNotIn(outside, team)
		self.assertIn(outside, [row["name"] for row in self.widget("top_open_deals", BOSS)["rows"]])
