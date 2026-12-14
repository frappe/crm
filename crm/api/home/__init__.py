from typing import Literal

import frappe
from frappe import _

from crm.api.dashboard.digest import OPT_OUT_KEY
from crm.api.deprecation import moved_to
from crm.api.home import ui
from crm.fcrm.doctype.crm_dashboard import brief
from crm.fcrm.doctype.crm_dashboard.home_layout import DEFAULT_PERIOD, WIDGETS, get_period, role_for
from crm.fcrm.doctype.crm_dashboard.home_scope import Mine, Team
from crm.fcrm.doctype.crm_dashboard.home_widgets import (
	DOCTYPES,
	TABBED_WIDGETS,
	WIDGET_DATA,
	FollowUpsDue,
	NewLeads,
	RepliesWaiting,
)
from crm.fcrm.doctype.crm_dashboard.recent_activity import RecentActivity
from crm.fcrm.doctype.crm_dashboard.sales_widgets import SALES_WIDGET_DATA
from crm.fcrm.doctype.crm_dashboard.team_widgets import TEAM_TABBED_WIDGETS, TEAM_WIDGET_DATA
from crm.fcrm.doctype.crm_task.rules import FOLLOW_UP_DOCTYPES
from crm.utils import sales_user_only

LANDING_PAGE_KEY = "crm_landing_page"

HomeWidget = Literal[
	"won_this_month",
	"expected_revenue",
	"funnel_conversion",
	"top_open_deals",
	"no_next_step",
	"todays_meetings",
	"recently_opened",
	"team_overview",
	"team_replies_waiting",
]
TabbedHomeWidget = Literal["tasks", "leads_and_deals", "overdue_and_unassigned"]
RecordChoice = Literal["Lead", "Deal", "Both"]
PeriodName = Literal["this_month", "last_week", "last_month", "last_3_months"]
NO_PERIOD = {"period": None, "from_date": None, "to_date": None}


@frappe.whitelist(methods=["POST"])
@sales_user_only
def set_landing_page(page: str | None = None):
	"""`page` is a page route name or a CRM View Settings name."""
	if not page or page == "Home":
		frappe.defaults.clear_user_default(LANDING_PAGE_KEY)
	else:
		frappe.defaults.set_user_default(LANDING_PAGE_KEY, page)


@frappe.whitelist(methods=["POST"])
@sales_user_only
def set_morning_digest(enabled: bool):
	if enabled:
		frappe.defaults.clear_user_default(OPT_OUT_KEY)
	else:
		frappe.defaults.set_user_default(OPT_OUT_KEY, "0")


@frappe.whitelist(methods=["GET", "POST"])
@frappe.read_only()
@sales_user_only
def get_counts() -> dict:
	"""Return the user's replies_waiting, follow_ups_due and new_leads counts.

	Counts cover the leads and deals the user owns or is assigned to.
	"""
	mine = Mine(frappe.session.user)
	return {
		"replies_waiting": RepliesWaiting(FOLLOW_UP_DOCTYPES, mine).count(),
		"follow_ups_due": FollowUpsDue(FOLLOW_UP_DOCTYPES, mine).count(),
		"new_leads": NewLeads(("CRM Lead",), mine).count(),
	}


@frappe.whitelist(methods=["GET", "POST"])
@frappe.read_only()
@sales_user_only
def get_brief(tab: Literal["mine", "team"] | None = None) -> dict:
	"""Return the user's brief: what needs them today, as lines with counts and rows.

	The reply names its tab and doctype (Lead, Deal or Both).
	tab: mine, or team for managers; default the tab the user last opened.
	"""
	return brief.get_brief(frappe.session.user, tab)


@frappe.whitelist(methods=["GET", "POST"])
@frappe.read_only()
@sales_user_only
def get_tab(widget: TabbedHomeWidget, tab: str, doctype: RecordChoice | None = None) -> dict:
	"""Return one tab of a tabbed Home widget: rows (up to 6), total, counts.

	widget: tasks (tabs all, due, upcoming, unlinked), leads_and_deals (tabs replies, new), or for
	managers overdue_and_unassigned (tabs overdue, unassigned; overdue rows have assigned_to and
	assigned_to_full_name).
	tab: one of the widget's tabs, above.
	doctype: Lead, Deal or Both (default).
	"""
	return get_tab_data(widget, tab, doctype)


@frappe.whitelist(methods=["GET", "POST"])
@frappe.read_only()
@sales_user_only
def get_widget(
	widget: HomeWidget,
	doctype: RecordChoice | None = None,
	period: PeriodName | None = None,
	filters: dict | None = None,
) -> dict:
	"""Return one Home widget's figures, plus period, from_date and to_date.

	Sales figures count the deals the user owns; a manager's count their team's. Amounts are in
	the base currency. A widget with no window returns null period, from_date and to_date.
	- won_this_month: value of deals won in the period (default last_month, the last 30 days; this_month
	  is the calendar month so far), with delta (% against the period before), currency, sparkline.
	- expected_revenue: open deals' expected value times stage probability now (value), delta and
	  sparkline across the period, currency; forecasting false when forecasting is off.
	- funnel_conversion: rows of deal stages with count, for deals in the period.
	- top_open_deals: rows of the largest open deals (name, status, title, value), currency.
	- no_next_step: rows of leads and deals idle 7 days with no open task, total.
	- todays_meetings: rows of today's events with attendees, total.
	- recently_opened: rows of leads and deals the user worked on in the last 7 days.
	- team_overview (managers): rows per team member (user, full_name, open, replies_waiting,
	  no_next_step, overdue_follow_ups, first_response_time, sla_met, sla_total) for records created in
	  the period that match filters.
	- team_replies_waiting (managers): rows of records awaiting a reply, with owner and
	  owner_full_name, total.
	widget: the widget key, above.
	doctype: Lead, Deal or Both (default); only for widgets that list leads and deals.
	period: this_month, last_week, last_month (default) or last_3_months; for won_this_month,
	expected_revenue, funnel_conversion and team_overview.
	filters: field filters for team_overview, such as {"source": "Website"}.
	"""
	return get_widget_data(widget, doctype, period=period, filters=filters)


def get_widget_data(
	widget: str,
	doctype: str | None = None,
	user: str | None = None,
	period: str | None = None,
	filters: dict | None = None,
) -> dict:
	user = user or frappe.session.user
	doctype = doctype or "Both"
	shared = {**WIDGET_DATA, **SALES_WIDGET_DATA, "recently_opened": RecentActivity}
	if widget not in shared and widget not in TEAM_WIDGET_DATA:
		frappe.throw(_("Home widget {0} has no data").format(widget))
	if doctype not in DOCTYPES:
		frappe.throw(_("Home widget {0} can only be set to Lead, Deal or Both").format(widget))

	window = get_period(period or DEFAULT_PERIOD) if WIDGETS[widget].period_setting else None
	dates = window.as_dict() if window else NO_PERIOD
	if widget in SALES_WIDGET_DATA:
		widget_data = SALES_WIDGET_DATA[widget](DOCTYPES[doctype], Mine(user), period or DEFAULT_PERIOD)
		return {**widget_data.summary(), **dates}
	if widget in shared:
		return {**shared[widget](DOCTYPES[doctype], Mine(user)).summary(), **dates}
	if role_for(user) != "manager":
		frappe.throw(
			_("Home widget {0} is only available to managers").format(widget), frappe.PermissionError
		)
	args = (DOCTYPES[doctype], Team(user))
	if window:
		args += (window.name,)
	kwargs = {"filters": filters or {}} if WIDGETS[widget].filter_setting else {}
	return {**TEAM_WIDGET_DATA[widget](*args, **kwargs).summary(), **dates}


def get_tab_data(widget: str, tab: str, doctype: str | None = None, user: str | None = None) -> dict:
	user = user or frappe.session.user
	doctype = doctype or "Both"
	if widget not in TABBED_WIDGETS and widget not in TEAM_TABBED_WIDGETS:
		frappe.throw(_("Home widget {0} has no tabs").format(widget))
	if doctype not in DOCTYPES:
		frappe.throw(_("Home widget {0} can only be set to Lead, Deal or Both").format(widget))
	if widget in TABBED_WIDGETS:
		return TABBED_WIDGETS[widget](DOCTYPES[doctype], Mine(user), tab).summary()
	if role_for(user) != "manager":
		frappe.throw(
			_("Home widget {0} is only available to managers").format(widget), frappe.PermissionError
		)
	return TEAM_TABBED_WIDGETS[widget](DOCTYPES[doctype], Team(user), tab).summary()


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(ui.get_layout)
def get_layout() -> dict:
	return ui.get_layout()


@frappe.whitelist(methods=["POST"])
@moved_to(ui.save_layout)
def save_layout(layout: list | str) -> dict:
	return ui.save_layout(frappe.parse_json(layout))


@frappe.whitelist(methods=["POST"])
@moved_to(ui.reset_layout)
def reset_layout() -> dict:
	return ui.reset_layout()


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(ui.get_default_layout)
def get_default_layout(role: str) -> dict:
	return ui.get_default_layout(role)


@frappe.whitelist(methods=["POST"])
@moved_to(ui.save_default_layout)
def save_default_layout(role: str, layout: list | str) -> dict:
	return ui.save_default_layout(role, frappe.parse_json(layout))


@frappe.whitelist(methods=["POST"])
@moved_to(ui.reset_default_layout)
def reset_default_layout(role: str) -> dict:
	return ui.reset_default_layout(role)


@frappe.whitelist(methods=["POST"])
@moved_to(ui.set_brief_tab)
def set_brief_tab(tab: str):
	return ui.set_brief_tab(tab)


@frappe.whitelist(methods=["POST"])
@moved_to(ui.set_brief_doctype)
def set_brief_doctype(doctype: str):
	return ui.set_brief_doctype(doctype)


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(ui.get_brief_count)
def get_brief_count(tab: str) -> int:
	return ui.get_brief_count(tab)


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(ui.get_brief_records)
def get_brief_records(tab: str, kind: str, doctype: str | None = None, member: str | None = None) -> list:
	return ui.get_brief_records(tab, kind, doctype, member)


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(ui.get_ask_flow)
def get_ask_flow() -> dict:
	return ui.get_ask_flow()


@frappe.whitelist(methods=["POST"])
@moved_to(ui.ask_flow)
def ask_flow(message: str) -> dict:
	return ui.ask_flow(message)
