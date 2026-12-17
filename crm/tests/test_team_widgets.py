from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import add_days, add_to_date, get_datetime, get_fullname, now_datetime, nowdate

from crm.api.home import get_tab_data, get_widget_data
from crm.fcrm.doctype.crm_dashboard import team_widgets
from crm.fcrm.doctype.crm_dashboard.home_layout import DEFAULT_PERIOD
from crm.fcrm.doctype.crm_dashboard.home_widgets import DOCTYPES, NoNextStep, RepliesWaiting
from crm.tests.test_home import AGENT, MANAGER, make_deal, make_lead, make_user
from crm.tests.test_home_widgets import HomeWidgetTestCase, names, status

OUTSIDER = "home.outsider@example.com"
BOSS = "home.boss@example.com"
OTHER_MANAGER = "home.manager2@example.com"


class TeamWidgetTestCase(HomeWidgetTestCase):
	"""MANAGER heads a Sales Hierarchy subtree with AGENT under them. OUTSIDER is outside
	that subtree and BOSS is a Sales Manager outside the hierarchy, so BOSS sees everyone."""

	def setUp(self):
		super().setUp()
		make_user(OUTSIDER, "Sales User")
		make_user(BOSS, "Sales User", "Sales Manager")
		frappe.db.set_single_value("FCRM Settings", "enable_sales_hierarchy", 1)
		frappe.db.delete("CRM Sales Hierarchy", {"user": ["in", [AGENT, MANAGER, OUTSIDER, BOSS]]})
		head = hierarchy_node(MANAGER, is_group=1)
		hierarchy_node(AGENT, reports_to=head)
		hierarchy_node(OUTSIDER)

	def team(self, widget, user=MANAGER, doctype="Both", period=None):
		return get_widget_data(widget, doctype, user, period)

	def merged(self, tab, user=MANAGER, doctype="Both"):
		return get_tab_data("overdue_and_unassigned", tab, doctype, user)


class TestTeamScope(TeamWidgetTestCase):
	def test_manager_in_the_hierarchy_sees_their_subtree(self):
		mine = self.lead(lead_owner=MANAGER, awaiting_reply_since=now_datetime())
		reports = self.lead(awaiting_reply_since=now_datetime())
		self.lead(lead_owner=OUTSIDER, awaiting_reply_since=now_datetime())
		self.assertEqual(set(names(self.team("team_replies_waiting"))), {mine, reports})

	def test_manager_outside_the_hierarchy_and_system_manager_see_everyone(self):
		long_ago = add_to_date(now_datetime(), years=-20)
		leads = {
			self.lead(awaiting_reply_since=long_ago),
			self.lead(lead_owner=OUTSIDER, awaiting_reply_since=long_ago),
		}
		for user in (BOSS, "Administrator"):
			self.assertTrue(leads <= set(names(self.team("team_replies_waiting", user))))

	def test_agents_cannot_load_team_widgets(self):
		with self.assertRaises(frappe.PermissionError):
			self.team("team_replies_waiting", AGENT)


class TestTeamRepliesWaiting(TeamWidgetTestCase):
	def test_oldest_wait_first_with_owner(self):
		newer = self.lead(awaiting_reply_since=add_to_date(now_datetime(), hours=-1))
		older = self.deal(deal_owner=MANAGER, awaiting_reply_since=add_to_date(now_datetime(), hours=-3))
		rows = self.team("team_replies_waiting")["rows"]
		self.assertEqual([(row["name"], row["owner"]) for row in rows], [(older, MANAGER), (newer, AGENT)])
		self.assertEqual(rows[1]["owner_full_name"], get_fullname(AGENT))

	def test_assignee_stands_in_for_a_missing_owner(self):
		lead = self.lead(awaiting_reply_since=now_datetime())
		frappe.db.set_value("CRM Lead", lead, "lead_owner", None)
		self.assertEqual(self.team("team_replies_waiting")["rows"][0]["owner"], AGENT)


class TestTeamOverdueFollowUps(TeamWidgetTestCase):
	def test_team_follow_ups_overdue_in_the_last_30_days_with_owner(self):
		mine = self.follow_up(add_days(now_datetime(), -2), assigned_to=MANAGER)
		reports = self.follow_up(add_days(nowdate(), -30), all_day=1)
		self.follow_up(add_days(nowdate(), -31), all_day=1)
		self.follow_up(nowdate(), all_day=1)
		self.follow_up(add_days(now_datetime(), -1), assigned_to=OUTSIDER)
		self.follow_up(add_days(now_datetime(), -1), status="Done")

		rows = self.merged("overdue")["rows"]
		self.assertEqual(
			[(row["name"], row["assigned_to"]) for row in rows], [(reports, AGENT), (mine, MANAGER)]
		)
		self.assertEqual(rows[0]["assigned_to_full_name"], get_fullname(AGENT))

	def test_manager_outside_the_hierarchy_sees_every_sales_user(self):
		before = self.merged("overdue", BOSS)["total"]
		self.follow_up(add_days(now_datetime(), -1), assigned_to=OUTSIDER)
		self.assertEqual(self.merged("overdue", BOSS)["total"], before + 1)


class TestUnassigned(TeamWidgetTestCase):
	def unassigned(self, **kwargs):
		return make_lead(**{"status": self.open_lead, **kwargs})

	def test_new_records_without_an_assignee_newest_first(self):
		older = self.unassigned()
		# a second, not a day: records made earlier in the run would otherwise be newer
		frappe.db.set_value("CRM Lead", older, "creation", add_to_date(now_datetime(), seconds=-1))
		newer = self.unassigned()
		deal = make_deal(status=status("CRM Deal Status", "Open"))
		self.lead()
		self.unassigned(status=self.ongoing_lead)
		self.unassigned(converted=1)

		rows = names(self.merged("unassigned", BOSS))
		self.assertEqual(rows[:3], [deal, newer, older])
		self.assertNotIn(deal, names(self.merged("unassigned", BOSS, "Lead")))

	def test_count_stops_at_the_cap(self):
		def team_lead_without_assignee():
			frappe.db.set_value("CRM Lead", self.lead(), "_assign", None)

		with patch.object(team_widgets, "UNASSIGNED_CAP", 2):
			team_lead_without_assignee()
			team_lead_without_assignee()
			self.assertEqual(self.summary(), 2)
			team_lead_without_assignee()
			self.assertEqual(self.summary(), 2)

	def summary(self):
		data = self.merged("unassigned")
		return data["total"]


class TestTeamOverview(TeamWidgetTestCase):
	def setUp(self):
		super().setUp()
		self.clear_cache()

	def tearDown(self):
		self.clear_cache()
		super().tearDown()

	def clear_cache(self):
		frappe.cache.delete_keys("crm:home:team_overview:")

	def overview(self, user=MANAGER, period=None):
		return {row["user"]: row for row in self.team("team_overview", user, period=period)["rows"]}

	def test_administrator_is_not_a_member(self):
		self.assertNotIn("Administrator", self.overview(BOSS))

	def test_counts_per_member_match_their_own_widgets(self):
		self.lead(awaiting_reply_since=now_datetime())
		idle = self.lead()
		frappe.db.set_value(
			"CRM Lead", idle, "modified", add_days(now_datetime(), -10), update_modified=False
		)
		self.follow_up(add_days(now_datetime(), -1))
		for seconds in (600, 1200):
			responded = self.lead(status=self.closed_lead)
			frappe.db.set_value("CRM Lead", responded, "first_response_time", seconds)
		self.deal(deal_owner=MANAGER)

		overview = self.overview()
		self.assertEqual(set(overview), {MANAGER, AGENT})
		self.assertEqual(
			overview[AGENT],
			{
				"user": AGENT,
				"full_name": get_fullname(AGENT),
				"open": 3,
				"replies_waiting": 1,
				"no_next_step": 1,
				"overdue_follow_ups": 1,
				"first_response_time": 900,
				"sla_met": 0,
				"sla_total": 0,
			},
		)
		self.assertEqual(overview[AGENT]["replies_waiting"], self.data(RepliesWaiting)["total"])
		self.assertEqual(overview[AGENT]["no_next_step"], self.data(NoNextStep)["total"])
		self.assertEqual(overview[MANAGER]["open"], 1)

	def test_sla_counts_late_and_overdue_unanswered_records_as_missed(self):
		now = now_datetime()
		self.responded(response_by=add_to_date(now, hours=-1), first_responded_on=add_to_date(now, hours=-2))
		self.responded(response_by=add_to_date(now, hours=-2), first_responded_on=add_to_date(now, hours=-1))
		self.responded(response_by=add_to_date(now, hours=-1))
		self.responded(response_by=add_to_date(now, hours=1))
		self.lead()

		agent = self.overview()[AGENT]
		self.assertEqual((agent["sla_met"], agent["sla_total"]), (1, 3))

	def test_period_limits_response_time_and_sla_to_records_created_in_it(self):
		now = now_datetime()
		lead = self.responded(
			response_by=add_to_date(now, hours=-1),
			first_responded_on=add_to_date(now, hours=-2),
			first_response_time=600,
		)
		frappe.db.set_value("CRM Lead", lead, "creation", add_days(now, -10))

		self.assertNotIn(AGENT, self.overview(period="last_week"))
		last_month = self.overview(period="last_month")[AGENT]
		self.assertEqual((last_month["first_response_time"], last_month["sla_total"]), (600, 1))

	def test_period_limits_every_count_to_records_created_in_it(self):
		lead = self.lead(awaiting_reply_since=now_datetime())
		self.follow_up(add_days(now_datetime(), -1), reference=lead)
		frappe.db.set_value("CRM Lead", lead, "creation", add_days(now_datetime(), -10))

		self.assertNotIn(AGENT, self.overview(period="last_week"))
		agent = self.overview(period="last_month")[AGENT]
		self.assertEqual((agent["open"], agent["replies_waiting"], agent["overdue_follow_ups"]), (1, 1, 1))

	def test_a_member_with_nothing_to_show_is_left_out(self):
		self.lead()
		self.assertEqual(set(self.overview()), {AGENT})

	def test_rows_name_each_member(self):
		self.lead()
		self.assertEqual(self.overview()[AGENT]["full_name"], get_fullname(AGENT))

	def test_this_month_counts_records_created_since_the_first_of_the_month(self):
		with IntegrationTestCase.freeze_time(get_datetime("2026-11-15 12:00:00")):
			early = self.lead(awaiting_reply_since=now_datetime())
			late = self.lead(awaiting_reply_since=now_datetime())
			frappe.db.set_value("CRM Lead", early, "creation", "2026-10-31 23:30:00")
			frappe.db.set_value("CRM Lead", late, "creation", "2026-11-01 00:30:00")
			data = self.team("team_overview", period="this_month")

		self.assertEqual({row["user"]: row["open"] for row in data["rows"]}, {AGENT: 1})
		self.assertEqual((data["from_date"], data["to_date"]), ("2026-11-01", "2026-11-15"))

	def test_a_member_with_only_a_response_time_is_kept(self):
		responded = self.lead(lead_owner=MANAGER, status=self.closed_lead)
		frappe.db.set_value("CRM Lead", responded, "first_response_time", 600)
		self.assertEqual(self.overview()[MANAGER]["first_response_time"], 600)

	def test_unknown_period_is_rejected(self):
		with self.assertRaises(frappe.ValidationError):
			self.overview(period="yesterday")

	def responded(self, **values):
		lead = self.lead()
		frappe.db.set_value("CRM Lead", lead, values)
		return lead

	def test_filters_narrow_every_count(self):
		self.lead(organization="Acme", awaiting_reply_since=now_datetime())
		self.lead(organization="Other", awaiting_reply_since=now_datetime())
		every = self.agent_row()
		self.assertEqual((every["open"], every["replies_waiting"]), (2, 2))
		acme = self.agent_row({"organization": "Acme"})
		self.assertEqual((acme["open"], acme["replies_waiting"]), (1, 1))

	def test_a_filter_on_a_field_the_records_do_not_have_is_refused(self):
		for filters in ({"no_such_field": 1}, {"lead_owner.full_name": "Agent"}, [["name", "=", "x"]]):
			with self.assertRaises(frappe.ValidationError):
				get_widget_data("team_overview", "Lead", MANAGER, filters=filters)

	def test_different_filters_are_cached_apart(self):
		self.lead(organization="Acme")
		self.lead(organization="Other")
		self.assertEqual(self.agent_row({"organization": "Acme"})["open"], 1)
		self.assertEqual(self.agent_row()["open"], 2)

	def agent_row(self, filters=None):
		rows = get_widget_data("team_overview", "Lead", MANAGER, filters=filters)["rows"]
		return next(row for row in rows if row["user"] == AGENT)

	def test_cached_per_scope_for_a_few_minutes(self):
		make_user(OTHER_MANAGER, "Sales User", "Sales Manager")
		frappe.db.delete("CRM Sales Hierarchy", {"user": ["in", [OTHER_MANAGER, OUTSIDER]]})
		hierarchy_node(OUTSIDER, reports_to=hierarchy_node(OTHER_MANAGER, is_group=1))

		self.lead(lead_owner=OUTSIDER)
		self.assertNotIn(AGENT, self.overview())
		self.lead()
		self.assertNotIn(AGENT, self.overview())
		self.assertEqual(set(self.overview(OTHER_MANAGER)), {OUTSIDER})
		self.assertEqual(self.overview(BOSS)[AGENT]["open"], 1)

		ttl = frappe.cache.ttl(frappe.cache.make_key(overview_key(MANAGER)))
		self.assertTrue(120 <= ttl <= 300)


def overview_key(scope, period=DEFAULT_PERIOD, doctype="Both"):
	return team_widgets.overview_cache_key(scope, period, DOCTYPES[doctype])


def hierarchy_node(user, **kwargs):
	return frappe.get_doc({"doctype": "CRM Sales Hierarchy", "user": user, **kwargs}).insert().name


class TestOverdueAndUnassigned(TeamWidgetTestCase):
	def test_counts_both_tabs(self):
		make_lead(status=self.open_lead, lead_owner=AGENT)
		data = self.merged("unassigned", BOSS)
		self.assertEqual(set(data["counts"]), {"overdue", "unassigned"})

	def test_only_managers_can_read_it(self):
		with self.assertRaises(frappe.PermissionError):
			self.merged("overdue", AGENT)
