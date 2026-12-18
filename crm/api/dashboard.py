import json

import frappe
from frappe import _
from frappe.query_builder import Case, DocType, Field
from frappe.query_builder.functions import Avg, Coalesce, Count, Date, DateFormat, IfNull, Max, Sum
from pypika.functions import Function

from crm.fcrm.doctype.crm_dashboard.crm_dashboard import create_default_manager_dashboard
from crm.permissions import org_hierarchy
from crm.utils import sales_user_only

# Lost and On Hold are exits from the pipeline, not steps in it.
FUNNEL_STAGE_TYPES = ("Open", "Ongoing", "Won")


# Custom function for TIMESTAMPDIFF (MySQL/MariaDB)
class TimestampDiff(Function):
	def __init__(self, unit, start, end, **kwargs):
		super().__init__("TIMESTAMPDIFF", unit, start, end, **kwargs)


@frappe.whitelist()
def reset_to_default():
	frappe.only_for("System Manager", True)
	create_default_manager_dashboard(force=True)


SHIPPED_INSIGHTS_DASHBOARD = "crm"
SHIPPED_INSIGHTS_DASHBOARD_ROW = {"dashboard": SHIPPED_INSIGHTS_DASHBOARD, "label": "CRM", "is_default": 1}
PICKED_INSIGHTS_DASHBOARD_KEY = "crm_insights_dashboard"


@frappe.whitelist()
def customize_insights_dashboard(dashboard: str) -> dict:
	"""Copy a shipped Insights dashboard into a site-owned workbook and show the copy in CRM."""
	frappe.only_for("System Manager")
	original = frappe.get_doc("Insights Dashboard v3", dashboard)
	if not original.is_standard:
		frappe.throw(_("Only a dashboard shipped with an app can be customized"))

	names = copy_insights_workbook(original.workbook)
	copy = share_like_original(original, names)

	settings = frappe.get_single("FCRM Settings")
	row = get_insights_dashboard_row(settings, dashboard)
	row.customized_from = row.customized_from or dashboard
	row.dashboard = copy.name
	settings.save()
	return {"dashboard": copy.name, "workbook": copy.workbook}


@frappe.whitelist()
def reset_insights_dashboard(dashboard: str) -> str:
	"""Show the shipped dashboard again in place of its customized copy. The copy stays in Insights."""
	frappe.only_for("System Manager")
	settings = frappe.get_single("FCRM Settings")
	row = get_insights_dashboard_row(settings, dashboard)
	if not row.customized_from:
		frappe.throw(_("This dashboard is not customized"))

	row.dashboard, row.customized_from = row.customized_from, None
	settings.save()
	return row.dashboard


@frappe.whitelist()
def get_insights_dashboards() -> dict:
	"""The CRM dashboards this user may open, and the one they last picked."""
	rows = frappe.get_single("FCRM Settings").insights_dashboards
	rows = [row.as_dict() for row in rows] or [SHIPPED_INSIGHTS_DASHBOARD_ROW]
	fields = ("dashboard", "label", "is_default", "customized_from")
	return {
		"dashboards": [
			{field: row.get(field) for field in fields}
			for row in rows
			if can_open_insights_dashboard(row["dashboard"])
		],
		"picked": frappe.defaults.get_user_default(PICKED_INSIGHTS_DASHBOARD_KEY),
	}


@frappe.whitelist()
def pick_insights_dashboard(dashboard: str) -> None:
	"""Remember the dashboard this user last opened, across devices."""
	frappe.defaults.set_user_default(PICKED_INSIGHTS_DASHBOARD_KEY, dashboard)


def can_open_insights_dashboard(dashboard: str) -> bool:
	from insights.resolver import DASHBOARD, resolve_for_read

	try:
		resolve_for_read(DASHBOARD, dashboard)
		return True
	except frappe.DoesNotExistError:
		return False


def copy_insights_workbook(workbook: str) -> dict:
	from insights.insights.doctype.insights_workbook.insights_workbook import import_workbook

	doc = frappe.get_doc("Insights Workbook", workbook)
	contents = doc.export()
	contents["title"] = _("{0} (Customized)").format(doc.title)
	return import_workbook(contents)["names"]


def share_like_original(original, names: dict):
	"""Readers of the shipped dashboard keep seeing the copy.

	Charts run as the reader, like the shipped ones, so readers can drill down. Only when
	Insights team permissions are on do they run as the owner, since readers lack table grants.
	"""
	copy = frappe.get_doc("Insights Dashboard v3", names[original.name])
	copy.visibility = original.visibility
	copy.set("visible_to_roles", [{"role": row.role} for row in original.visible_to_roles])
	copy.save()

	if not frappe.db.get_single_value("Insights Settings", "enable_permissions"):
		return copy

	for chart in frappe.get_all("Insights Chart v3", {"workbook": copy.workbook}, pluck="name"):
		chart_doc = frappe.get_doc("Insights Chart v3", chart)
		chart_doc.run_as_owner = 1
		chart_doc.save()
	return copy


def get_insights_dashboard_row(settings, dashboard: str):
	if not settings.insights_dashboards:
		settings.append("insights_dashboards", dict(SHIPPED_INSIGHTS_DASHBOARD_ROW))
	for row in settings.insights_dashboards:
		if row.dashboard == dashboard:
			return row
	frappe.throw(_("Dashboard {0} is not added to CRM").format(dashboard))


def _dashboard_scope(user: str | None) -> tuple[str | None, list[str] | None]:
	"""Resolve the caller's own, team or unrestricted chart scope."""
	current = frappe.session.user
	if not {"Sales Manager", "System Manager"}.intersection(frappe.get_roles()):
		return current, [current]
	if not org_hierarchy.permission_query_conditions(current, "CRM Lead"):
		return user, None
	owners = org_hierarchy.team_members_query(current).run(pluck=True)
	if user and user not in owners:
		frappe.throw(_("You can only see the figures of your own team."), frappe.PermissionError)
	return user, owners


@frappe.whitelist()
@sales_user_only
def get_dashboard(
	from_date: str | None = None,
	to_date: str | None = None,
	user: str | None = None,
	include_users: bool = False,
) -> list | dict:
	"""Return dashboard charts and optionally the users available in the owner filter."""

	if not from_date or not to_date:
		from_date = frappe.utils.get_first_day(from_date or frappe.utils.nowdate())
		to_date = frappe.utils.get_last_day(to_date or frappe.utils.nowdate())

	user, allowed = _dashboard_scope(user)
	owners = None if user else allowed
	layout = _dashboard_layout()
	for item in layout:
		method = _CHARTS.get(item["name"])
		item["data"] = method(from_date, to_date, user, owners) if method else None
	if include_users:
		return {"layout": layout, "users": allowed}
	return layout


def _dashboard_layout():
	dashboard = frappe.db.exists("CRM Dashboard", "Manager Dashboard")

	layout = []

	if not dashboard:
		layout = json.loads(create_default_manager_dashboard())
		frappe.db.commit()  # persist the auto-created default dashboard  # nosemgrep
	else:
		layout = json.loads(frappe.db.get_value("CRM Dashboard", "Manager Dashboard", "layout") or "[]")

	return layout


@frappe.whitelist()
@sales_user_only
def get_chart(
	name: str, type: str, from_date: str | None = None, to_date: str | None = None, user: str | None = None
):
	"""
	Get number chart data for the dashboard.
	"""
	if not from_date or not to_date:
		from_date = frappe.utils.get_first_day(from_date or frappe.utils.nowdate())
		to_date = frappe.utils.get_last_day(to_date or frappe.utils.nowdate())

	user, allowed = _dashboard_scope(user)
	owners = None if user else allowed

	method = _CHARTS.get(name)
	if not method:
		return {"error": _("Invalid chart name")}
	return method(from_date, to_date, user, owners)


def get_total_leads(
	from_date: str | None = None,
	to_date: str | None = None,
	user: str | None = None,
	owners: list[str] | None = None,
):
	"""
	Get lead count for the dashboard.
	"""
	diff = frappe.utils.date_diff(to_date, from_date)
	if diff == 0:
		diff = 1

	prev_from_date = frappe.utils.add_days(from_date, -diff)
	to_date_plus_one = frappe.utils.add_days(to_date, 1)

	Lead = DocType("CRM Lead")

	# Build conditions for current period
	current_cond = (Lead.creation >= from_date) & (Lead.creation < to_date_plus_one)
	if (owned := owned_by(Lead.lead_owner, user, owners)) is not None:
		current_cond = current_cond & owned

	# Build conditions for previous period
	prev_cond = (Lead.creation >= prev_from_date) & (Lead.creation < from_date)
	if (owned := owned_by(Lead.lead_owner, user, owners)) is not None:
		prev_cond = prev_cond & owned

	# Build query with CASE expressions
	query = frappe.qb.from_(Lead).select(
		Count(Case().when(current_cond, Lead.name).else_(None)).as_("current_month_leads"),
		Count(Case().when(prev_cond, Lead.name).else_(None)).as_("prev_month_leads"),
	)

	result = query.run(as_dict=True)

	current_month_leads = result[0].current_month_leads or 0
	prev_month_leads = result[0].prev_month_leads or 0

	delta_in_percentage = (
		(current_month_leads - prev_month_leads) / prev_month_leads * 100 if prev_month_leads else 0
	)

	return {
		"title": _("Total leads"),
		"tooltip": _("Total number of leads"),
		"value": current_month_leads,
		"delta": delta_in_percentage,
		"deltaSuffix": "%",
	}


def get_ongoing_deals(
	from_date: str | None = None,
	to_date: str | None = None,
	user: str | None = None,
	owners: list[str] | None = None,
):
	"""
	Get ongoing deal count for the dashboard, and also calculate average deal value for ongoing deals.
	"""
	diff = frappe.utils.date_diff(to_date, from_date)
	if diff == 0:
		diff = 1

	prev_from_date = frappe.utils.add_days(from_date, -diff)
	to_date_plus_one = frappe.utils.add_days(to_date, 1)

	Deal = DocType("CRM Deal")
	Status = DocType("CRM Deal Status")

	# Build conditions for current period
	current_cond = (
		(Deal.creation >= from_date)
		& (Deal.creation < to_date_plus_one)
		& (Status.type.notin(["Won", "Lost"]))
	)
	if (owned := owned_by(Deal.deal_owner, user, owners)) is not None:
		current_cond = current_cond & owned

	# Build conditions for previous period
	prev_cond = (
		(Deal.creation >= prev_from_date) & (Deal.creation < from_date) & (Status.type.notin(["Won", "Lost"]))
	)
	if (owned := owned_by(Deal.deal_owner, user, owners)) is not None:
		prev_cond = prev_cond & owned

	# Build query with CASE expressions
	query = (
		frappe.qb.from_(Deal)
		.join(Status)
		.on(Deal.status == Status.name)
		.select(
			Count(Case().when(current_cond, Deal.name).else_(None)).as_("current_month_deals"),
			Count(Case().when(prev_cond, Deal.name).else_(None)).as_("prev_month_deals"),
		)
	)

	result = query.run(as_dict=True)

	current_month_deals = result[0].current_month_deals or 0
	prev_month_deals = result[0].prev_month_deals or 0

	delta_in_percentage = (
		(current_month_deals - prev_month_deals) / prev_month_deals * 100 if prev_month_deals else 0
	)

	return {
		"title": _("Ongoing deals"),
		"tooltip": _("Total number of non won/lost deals"),
		"value": current_month_deals,
		"delta": delta_in_percentage,
		"deltaSuffix": "%",
	}


def get_average_ongoing_deal_value(
	from_date: str | None = None,
	to_date: str | None = None,
	user: str | None = None,
	owners: list[str] | None = None,
):
	"""
	Get ongoing deal count for the dashboard, and also calculate average deal value for ongoing deals.
	"""
	diff = frappe.utils.date_diff(to_date, from_date)
	if diff == 0:
		diff = 1

	prev_from_date = frappe.utils.add_days(from_date, -diff)
	to_date_plus_one = frappe.utils.add_days(to_date, 1)

	Deal = DocType("CRM Deal")
	Status = DocType("CRM Deal Status")

	# Build conditions for current period
	current_cond = (
		(Deal.creation >= from_date)
		& (Deal.creation < to_date_plus_one)
		& (Status.type.notin(["Won", "Lost"]))
	)
	if (owned := owned_by(Deal.deal_owner, user, owners)) is not None:
		current_cond = current_cond & owned

	# Build conditions for previous period
	prev_cond = (
		(Deal.creation >= prev_from_date) & (Deal.creation < from_date) & (Status.type.notin(["Won", "Lost"]))
	)
	if (owned := owned_by(Deal.deal_owner, user, owners)) is not None:
		prev_cond = prev_cond & owned

	# Calculate deal value with exchange rate
	deal_value_expr = Deal.deal_value * IfNull(Deal.exchange_rate, 1)

	# Build query with CASE expressions
	query = (
		frappe.qb.from_(Deal)
		.join(Status)
		.on(Deal.status == Status.name)
		.select(
			Avg(Case().when(current_cond, deal_value_expr).else_(None)).as_("current_month_avg_value"),
			Avg(Case().when(prev_cond, deal_value_expr).else_(None)).as_("prev_month_avg_value"),
		)
	)

	result = query.run(as_dict=True)

	current_month_avg_value = result[0].current_month_avg_value or 0
	prev_month_avg_value = result[0].prev_month_avg_value or 0

	avg_value_delta = current_month_avg_value - prev_month_avg_value if prev_month_avg_value else 0

	return {
		"title": _("Avg. ongoing deal value"),
		"tooltip": _("Average deal value of non won/lost deals"),
		"value": current_month_avg_value,
		"delta": avg_value_delta,
		"prefix": get_base_currency_symbol(),
	}


def get_won_deals(
	from_date: str | None = None,
	to_date: str | None = None,
	user: str | None = None,
	owners: list[str] | None = None,
):
	"""
	Get won deal count for the dashboard, and also calculate average deal value for won deals.
	"""
	diff = frappe.utils.date_diff(to_date, from_date)
	if diff == 0:
		diff = 1

	prev_from_date = frappe.utils.add_days(from_date, -diff)
	to_date_plus_one = frappe.utils.add_days(to_date, 1)

	Deal = DocType("CRM Deal")
	Status = DocType("CRM Deal Status")

	# Build conditions for current period
	current_cond = (
		(Deal.closed_date >= from_date) & (Deal.closed_date < to_date_plus_one) & (Status.type == "Won")
	)
	if (owned := owned_by(Deal.deal_owner, user, owners)) is not None:
		current_cond = current_cond & owned

	# Build conditions for previous period
	prev_cond = (Deal.closed_date >= prev_from_date) & (Deal.closed_date < from_date) & (Status.type == "Won")
	if (owned := owned_by(Deal.deal_owner, user, owners)) is not None:
		prev_cond = prev_cond & owned

	# Build query with CASE expressions
	query = (
		frappe.qb.from_(Deal)
		.join(Status)
		.on(Deal.status == Status.name)
		.select(
			Count(Case().when(current_cond, Deal.name).else_(None)).as_("current_month_deals"),
			Count(Case().when(prev_cond, Deal.name).else_(None)).as_("prev_month_deals"),
		)
	)

	result = query.run(as_dict=True)

	current_month_deals = result[0].current_month_deals or 0
	prev_month_deals = result[0].prev_month_deals or 0

	delta_in_percentage = (
		(current_month_deals - prev_month_deals) / prev_month_deals * 100 if prev_month_deals else 0
	)

	return {
		"title": _("Won deals"),
		"tooltip": _("Total number of won deals based on its closure date"),
		"value": current_month_deals,
		"delta": delta_in_percentage,
		"deltaSuffix": "%",
	}


def get_average_won_deal_value(
	from_date: str | None = None,
	to_date: str | None = None,
	user: str | None = None,
	owners: list[str] | None = None,
):
	"""
	Get won deal count for the dashboard, and also calculate average deal value for won deals.
	"""
	diff = frappe.utils.date_diff(to_date, from_date)
	if diff == 0:
		diff = 1

	prev_from_date = frappe.utils.add_days(from_date, -diff)
	to_date_plus_one = frappe.utils.add_days(to_date, 1)

	Deal = DocType("CRM Deal")
	Status = DocType("CRM Deal Status")

	# Build conditions for current period
	current_cond = (
		(Deal.closed_date >= from_date) & (Deal.closed_date < to_date_plus_one) & (Status.type == "Won")
	)
	if (owned := owned_by(Deal.deal_owner, user, owners)) is not None:
		current_cond = current_cond & owned

	# Build conditions for previous period
	prev_cond = (Deal.closed_date >= prev_from_date) & (Deal.closed_date < from_date) & (Status.type == "Won")
	if (owned := owned_by(Deal.deal_owner, user, owners)) is not None:
		prev_cond = prev_cond & owned

	# Calculate deal value with exchange rate
	deal_value_expr = Deal.deal_value * IfNull(Deal.exchange_rate, 1)

	# Build query with CASE expressions
	query = (
		frappe.qb.from_(Deal)
		.join(Status)
		.on(Deal.status == Status.name)
		.select(
			Avg(Case().when(current_cond, deal_value_expr).else_(None)).as_("current_month_avg_value"),
			Avg(Case().when(prev_cond, deal_value_expr).else_(None)).as_("prev_month_avg_value"),
		)
	)

	result = query.run(as_dict=True)

	current_month_avg_value = result[0].current_month_avg_value or 0
	prev_month_avg_value = result[0].prev_month_avg_value or 0

	avg_value_delta = current_month_avg_value - prev_month_avg_value if prev_month_avg_value else 0

	return {
		"title": _("Avg. won deal value"),
		"tooltip": _("Average deal value of won deals"),
		"value": current_month_avg_value,
		"delta": avg_value_delta,
		"prefix": get_base_currency_symbol(),
	}


def get_average_deal_value(
	from_date: str | None = None,
	to_date: str | None = None,
	user: str | None = None,
	owners: list[str] | None = None,
):
	"""
	Get average deal value for the dashboard.
	"""
	diff = frappe.utils.date_diff(to_date, from_date)
	if diff == 0:
		diff = 1

	prev_from_date = frappe.utils.add_days(from_date, -diff)
	to_date_plus_one = frappe.utils.add_days(to_date, 1)

	Deal = DocType("CRM Deal")
	Status = DocType("CRM Deal Status")

	# Build conditions for current period
	current_cond = (Deal.creation >= from_date) & (Deal.creation < to_date_plus_one) & (Status.type != "Lost")
	if (owned := owned_by(Deal.deal_owner, user, owners)) is not None:
		current_cond = current_cond & owned

	# Build conditions for previous period
	prev_cond = (Deal.creation >= prev_from_date) & (Deal.creation < from_date) & (Status.type != "Lost")
	if (owned := owned_by(Deal.deal_owner, user, owners)) is not None:
		prev_cond = prev_cond & owned

	# Calculate deal value with exchange rate
	deal_value_expr = Deal.deal_value * IfNull(Deal.exchange_rate, 1)

	# Build query with CASE expressions
	query = (
		frappe.qb.from_(Deal)
		.join(Status)
		.on(Deal.status == Status.name)
		.select(
			Avg(Case().when(current_cond, deal_value_expr).else_(None)).as_("current_month_avg"),
			Avg(Case().when(prev_cond, deal_value_expr).else_(None)).as_("prev_month_avg"),
		)
	)

	result = query.run(as_dict=True)

	current_month_avg = result[0].current_month_avg or 0
	prev_month_avg = result[0].prev_month_avg or 0

	delta = current_month_avg - prev_month_avg if prev_month_avg else 0

	return {
		"title": _("Avg. deal value"),
		"tooltip": _("Average deal value of ongoing & won deals"),
		"value": current_month_avg,
		"prefix": get_base_currency_symbol(),
		"delta": delta,
	}


def get_average_time_to_close_a_lead(
	from_date: str | None = None,
	to_date: str | None = None,
	user: str | None = None,
	owners: list[str] | None = None,
):
	"""
	Get average time to close deals for the dashboard.
	"""
	diff = frappe.utils.date_diff(to_date, from_date)
	if diff == 0:
		diff = 1

	prev_from_date = frappe.utils.add_days(from_date, -diff)
	to_date_plus_one = frappe.utils.add_days(to_date, 1)
	prev_to_date = from_date

	Deal = DocType("CRM Deal")
	Status = DocType("CRM Deal Status")
	Lead = DocType("CRM Lead")

	# Base condition: closed_date is not null and status type is Won
	base_cond = (Deal.closed_date.isnotnull()) & (Status.type == "Won")
	if (owned := owned_by(Deal.deal_owner, user, owners)) is not None:
		base_cond = base_cond & owned

	# Current period condition
	current_cond = (Deal.closed_date >= from_date) & (Deal.closed_date < to_date_plus_one)

	# Previous period condition
	prev_cond = (Deal.closed_date >= prev_from_date) & (Deal.closed_date < prev_to_date)

	# Calculate time difference from lead/deal creation to deal closure
	time_diff = TimestampDiff(
		frappe.qb.terms.LiteralValue("DAY"), Coalesce(Lead.creation, Deal.creation), Deal.closed_date
	)

	# Build query
	query = (
		frappe.qb.from_(Deal)
		.join(Status)
		.on(Deal.status == Status.name)
		.left_join(Lead)
		.on(Deal.lead == Lead.name)
		.where(base_cond)
		.select(
			Avg(Case().when(current_cond, time_diff).else_(None)).as_("current_avg_lead"),
			Avg(Case().when(prev_cond, time_diff).else_(None)).as_("prev_avg_lead"),
		)
	)

	result = query.run(as_dict=True)

	current_avg_lead = result[0].current_avg_lead or 0
	prev_avg_lead = result[0].prev_avg_lead or 0
	delta_lead = current_avg_lead - prev_avg_lead if prev_avg_lead else 0

	return {
		"title": _("Avg. time to close a lead"),
		"tooltip": _("Average time taken from lead creation to deal closure"),
		"value": current_avg_lead,
		"suffix": " days",
		"delta": delta_lead,
		"deltaSuffix": " days",
		"negativeIsBetter": True,
	}


def get_average_time_to_close_a_deal(
	from_date: str | None = None,
	to_date: str | None = None,
	user: str | None = None,
	owners: list[str] | None = None,
):
	"""
	Get average time to close deals for the dashboard.
	"""
	diff = frappe.utils.date_diff(to_date, from_date)
	if diff == 0:
		diff = 1

	prev_from_date = frappe.utils.add_days(from_date, -diff)
	to_date_plus_one = frappe.utils.add_days(to_date, 1)
	prev_to_date = from_date

	Deal = DocType("CRM Deal")
	Status = DocType("CRM Deal Status")
	Lead = DocType("CRM Lead")

	# Base condition: closed_date is not null and status type is Won
	base_cond = (Deal.closed_date.isnotnull()) & (Status.type == "Won")
	if (owned := owned_by(Deal.deal_owner, user, owners)) is not None:
		base_cond = base_cond & owned

	# Current period condition
	current_cond = (Deal.closed_date >= from_date) & (Deal.closed_date < to_date_plus_one)

	# Previous period condition
	prev_cond = (Deal.closed_date >= prev_from_date) & (Deal.closed_date < prev_to_date)

	# Calculate time difference from deal creation to deal closure
	time_diff = TimestampDiff(frappe.qb.terms.LiteralValue("DAY"), Deal.creation, Deal.closed_date)

	# Build query
	query = (
		frappe.qb.from_(Deal)
		.join(Status)
		.on(Deal.status == Status.name)
		.left_join(Lead)
		.on(Deal.lead == Lead.name)
		.where(base_cond)
		.select(
			Avg(Case().when(current_cond, time_diff).else_(None)).as_("current_avg_deal"),
			Avg(Case().when(prev_cond, time_diff).else_(None)).as_("prev_avg_deal"),
		)
	)

	result = query.run(as_dict=True)

	current_avg_deal = result[0].current_avg_deal or 0
	prev_avg_deal = result[0].prev_avg_deal or 0
	delta_deal = current_avg_deal - prev_avg_deal if prev_avg_deal else 0

	return {
		"title": _("Avg. time to close a deal"),
		"tooltip": _("Average time taken from deal creation to deal closure"),
		"value": current_avg_deal,
		"suffix": " days",
		"delta": delta_deal,
		"deltaSuffix": " days",
		"negativeIsBetter": True,
	}


def get_sales_trend(
	from_date: str | None = None,
	to_date: str | None = None,
	user: str | None = None,
	owners: list[str] | None = None,
):
	"""
	Get sales trend data for the dashboard.
	[
		{ date: new Date('2024-05-01'), leads: 45, deals: 23, won_deals: 12 },
		{ date: new Date('2024-05-02'), leads: 50, deals: 30, won_deals: 15 },
		...
	]
	"""
	if not from_date or not to_date:
		from_date = frappe.utils.get_first_day(from_date or frappe.utils.nowdate())
		to_date = frappe.utils.get_last_day(to_date or frappe.utils.nowdate())

	Lead = DocType("CRM Lead")
	Deal = DocType("CRM Deal")
	Status = DocType("CRM Deal Status")

	# Build leads query
	leads_query = (
		frappe.qb.from_(Lead)
		.select(
			Date(Lead.creation).as_("date"),
			Count("*").as_("leads"),
			frappe.qb.terms.ValueWrapper(0).as_("deals"),
			frappe.qb.terms.ValueWrapper(0).as_("won_deals"),
		)
		.where(Date(Lead.creation).between(from_date, to_date))
	)

	if (owned := owned_by(Lead.lead_owner, user, owners)) is not None:
		leads_query = leads_query.where(owned)

	leads_query = leads_query.groupby(Date(Lead.creation))

	# Build deals query
	deals_query = (
		frappe.qb.from_(Deal)
		.join(Status)
		.on(Deal.status == Status.name)
		.select(
			Date(Deal.creation).as_("date"),
			frappe.qb.terms.ValueWrapper(0).as_("leads"),
			Count("*").as_("deals"),
			Sum(Case().when(Status.type == "Won", 1).else_(0)).as_("won_deals"),
		)
		.where(Date(Deal.creation).between(from_date, to_date))
	)

	if (owned := owned_by(Deal.deal_owner, user, owners)) is not None:
		deals_query = deals_query.where(owned)

	deals_query = deals_query.groupby(Date(Deal.creation))

	# Combine with UNION ALL and aggregate by date
	union_query = leads_query.union_all(deals_query)

	# Wrap in outer query to aggregate by date
	daily = (
		frappe.qb.from_(union_query)
		.select(
			DateFormat(union_query.date, "%Y-%m-%d").as_("date"),
			Sum(union_query.leads).as_("leads"),
			Sum(union_query.deals).as_("deals"),
			Sum(union_query.won_deals).as_("won_deals"),
		)
		.groupby(union_query.date)
		.orderby(union_query.date)
	)

	result = daily.run(as_dict=True)

	sales_trend = [
		{
			"date": frappe.utils.get_datetime(row.date).strftime("%Y-%m-%d"),
			"leads": row.leads or 0,
			"deals": row.deals or 0,
			"won_deals": row.won_deals or 0,
		}
		for row in result
	]

	return {
		"data": sales_trend,
		"title": _("Sales trend"),
		"subtitle": _("Daily performance of leads, deals, and wins"),
		"xAxis": {
			"title": _("Date"),
			"key": "date",
			"type": "time",
			"timeGrain": "day",
		},
		"yAxis": {
			"title": _("Count"),
		},
		"series": [
			{"name": "leads", "type": "line", "showDataPoints": True},
			{"name": "deals", "type": "line", "showDataPoints": True},
			{"name": "won_deals", "type": "line", "showDataPoints": True},
		],
	}


def get_forecasted_revenue(
	from_date: str | None = None,
	to_date: str | None = None,
	user: str | None = None,
	owners: list[str] | None = None,
):
	"""
	Get forecasted revenue for the dashboard.
	[
		{ date: new Date('2024-05-01'), forecasted: 1200000, actual: 980000 },
		{ date: new Date('2024-06-01'), forecasted: 1350000, actual: 1120000 },
		{ date: new Date('2024-07-01'), forecasted: 1600000, actual: "" },
		{ date: new Date('2024-08-01'), forecasted: 1500000, actual: "" },
		...
	]
	"""
	# Using Frappe Query Builder with CASE expressions
	CRMDeal = DocType("CRM Deal")
	CRMDealStatus = DocType("CRM Deal Status")

	# Calculate the date 12 months ago
	twelve_months_ago = frappe.utils.add_months(frappe.utils.nowdate(), -12)

	forecasted_value = (
		Case()
		.when(CRMDealStatus.type == "Lost", 0)
		.else_(
			CRMDeal.expected_deal_value
			* IfNull(CRMDeal.probability, 0)
			/ 100
			* IfNull(CRMDeal.exchange_rate, 1)
		)
	)

	actual_value = (
		Case()
		.when(CRMDealStatus.type == "Won", CRMDeal.deal_value * IfNull(CRMDeal.exchange_rate, 1))
		.else_(0)
	)

	query = (
		frappe.qb.from_(CRMDeal)
		.join(CRMDealStatus)
		.on(CRMDeal.status == CRMDealStatus.name)
		.select(
			DateFormat(CRMDeal.expected_closure_date, "%Y-%m").as_("month"),
			Sum(forecasted_value).as_("forecasted"),
			Sum(actual_value).as_("actual"),
		)
		.where(CRMDeal.expected_closure_date >= twelve_months_ago)
		.groupby(DateFormat(CRMDeal.expected_closure_date, "%Y-%m"))
		.orderby(DateFormat(CRMDeal.expected_closure_date, "%Y-%m"))
	)

	if (owned := owned_by(CRMDeal.deal_owner, user, owners)) is not None:
		query = query.where(owned)

	result = query.run(as_dict=True)

	for row in result:
		row["month"] = frappe.utils.get_datetime(row["month"]).strftime("%Y-%m-01")
		row["forecasted"] = row["forecasted"] or ""
		row["actual"] = row["actual"] or ""

	return {
		"data": result or [],
		"title": _("Forecasted revenue"),
		"subtitle": _("Projected vs actual revenue based on deal probability"),
		"xAxis": {
			"title": _("Month"),
			"key": "month",
			"type": "time",
			"timeGrain": "month",
		},
		"yAxis": {
			"title": _("Revenue") + f" ({get_base_currency_symbol()})",
		},
		"series": [
			{"name": "forecasted", "type": "line", "showDataPoints": True},
			{"name": "actual", "type": "line", "showDataPoints": True},
		],
	}


def owned_by(owner_field, user: str | None = None, owners: list | None = None):
	"""One user's records, or those of a list of owners; None when neither narrows them."""
	if owners is not None:
		return owner_field.isin(owners or [None])
	if user:
		return owner_field == user
	return None


def get_funnel_conversion(
	from_date: str | None = None,
	to_date: str | None = None,
	user: str | None = None,
	owners: list | None = None,
):
	"""
	Leads created in the period, then the deals created in it counted at each stage. `owners`
	narrows to the records of a list of users, such as a manager's team on Home.
	[
		{ stage: 'Leads', count: 120 },
		{ stage: 'Qualification', count: 100 },
		{ stage: 'Proposal/Quotation', count: 80 },
		{ stage: 'Won', count: 30 },
	]
	"""
	if not from_date or not to_date:
		from_date = frappe.utils.get_first_day(from_date or frappe.utils.nowdate())
		to_date = frappe.utils.get_last_day(to_date or frappe.utils.nowdate())

	CRMLead = DocType("CRM Lead")
	query = (
		frappe.qb.from_(CRMLead)
		.select(Count("*").as_("count"))
		.where(Date(CRMLead.creation).between(from_date, to_date))
	)
	owned = owned_by(CRMLead.lead_owner, user, owners)
	if owned is not None:
		query = query.where(owned)

	result = [{"stage": "Leads", "count": query.run()[0][0]}]
	result += get_funnel_stage_counts(from_date, to_date, user, owners)

	return {
		"data": result or [],
		"title": _("Funnel conversion"),
		"subtitle": _("Lead to deal conversion pipeline"),
		"xAxis": {
			"title": _("Stage"),
			"key": "stage",
			"type": "category",
		},
		"yAxis": {
			"title": _("Count"),
		},
		"swapXY": True,
		"series": [
			{
				"name": "count",
				"type": "bar",
				"echartOptions": {
					"colorBy": "data",
				},
			},
		],
	}


def get_deals_by_stage_axis(
	from_date: str | None = None,
	to_date: str | None = None,
	user: str | None = None,
	owners: list[str] | None = None,
):
	"""
	Get deal data by stage for the dashboard.
	[
		{ stage: 'Prospecting', count: 120 },
		{ stage: 'Negotiation', count: 45 },
		...
	]
	"""
	if not from_date or not to_date:
		from_date = frappe.utils.get_first_day(from_date or frappe.utils.nowdate())
		to_date = frappe.utils.get_last_day(to_date or frappe.utils.nowdate())

	# Using Frappe Query Builder with NOT IN clause
	CRMDeal = DocType("CRM Deal")
	CRMDealStatus = DocType("CRM Deal Status")

	query = (
		frappe.qb.from_(CRMDeal)
		.join(CRMDealStatus)
		.on(CRMDeal.status == CRMDealStatus.name)
		.select(CRMDeal.status.as_("stage"), Count("*").as_("count"), CRMDealStatus.type.as_("status_type"))
		.where((Date(CRMDeal.creation).between(from_date, to_date)) & (CRMDealStatus.type.notin(["Lost"])))
		.groupby(CRMDeal.status)
		.orderby(Count("*"), order=frappe.qb.desc)
	)

	if (owned := owned_by(CRMDeal.deal_owner, user, owners)) is not None:
		query = query.where(owned)

	result = query.run(as_dict=True)

	return {
		"data": result or [],
		"title": _("Deals by ongoing & won stage"),
		"xAxis": {
			"title": _("Stage"),
			"key": "stage",
			"type": "category",
		},
		"yAxis": {"title": _("Count")},
		"series": [
			{"name": "count", "type": "bar"},
		],
	}


def get_deals_by_stage_donut(
	from_date: str | None = None,
	to_date: str | None = None,
	user: str | None = None,
	owners: list[str] | None = None,
):
	"""
	Get deal data by stage for the dashboard.
	[
		{ stage: 'Prospecting', count: 120 },
		{ stage: 'Negotiation', count: 45 },
		...
	]
	"""
	if not from_date or not to_date:
		from_date = frappe.utils.get_first_day(from_date or frappe.utils.nowdate())
		to_date = frappe.utils.get_last_day(to_date or frappe.utils.nowdate())

	# Using Frappe Query Builder with JOIN
	CRMDeal = DocType("CRM Deal")
	CRMDealStatus = DocType("CRM Deal Status")

	query = (
		frappe.qb.from_(CRMDeal)
		.join(CRMDealStatus)
		.on(CRMDeal.status == CRMDealStatus.name)
		.select(CRMDeal.status.as_("stage"), Count("*").as_("count"), CRMDealStatus.type.as_("status_type"))
		.where(Date(CRMDeal.creation).between(from_date, to_date))
		.groupby(CRMDeal.status)
		.orderby(Count("*"), order=frappe.qb.desc)
	)

	if (owned := owned_by(CRMDeal.deal_owner, user, owners)) is not None:
		query = query.where(owned)

	result = query.run(as_dict=True)

	return {
		"data": result or [],
		"title": _("Deals by stage"),
		"subtitle": _("Current pipeline distribution"),
		"categoryColumn": "stage",
		"valueColumn": "count",
	}


def get_lost_deal_reasons(
	from_date: str | None = None,
	to_date: str | None = None,
	user: str | None = None,
	owners: list[str] | None = None,
):
	"""
	Get lost deal reasons for the dashboard.
	[
		{ reason: 'Price too high', count: 20 },
		{ reason: 'Competitor won', count: 15 },
		...
	]
	"""
	if not from_date or not to_date:
		from_date = frappe.utils.get_first_day(from_date or frappe.utils.nowdate())
		to_date = frappe.utils.get_last_day(to_date or frappe.utils.nowdate())

	# Using Frappe Query Builder with JOIN
	CRMDeal = DocType("CRM Deal")
	CRMDealStatus = DocType("CRM Deal Status")

	query = (
		frappe.qb.from_(CRMDeal)
		.join(CRMDealStatus)
		.on(CRMDeal.status == CRMDealStatus.name)
		.select(CRMDeal.lost_reason.as_("reason"), Count("*").as_("count"))
		.where((Date(CRMDeal.creation).between(from_date, to_date)) & (CRMDealStatus.type == "Lost"))
		.groupby(CRMDeal.lost_reason)
		.having((CRMDeal.lost_reason.isnotnull()) & (CRMDeal.lost_reason != ""))
		.orderby(Count("*"), order=frappe.qb.desc)
	)

	if (owned := owned_by(CRMDeal.deal_owner, user, owners)) is not None:
		query = query.where(owned)

	result = query.run(as_dict=True)

	return {
		"data": result or [],
		"title": _("Lost deal reasons"),
		"subtitle": _("Common reasons for losing deals"),
		"xAxis": {
			"title": _("Reason"),
			"key": "reason",
			"type": "category",
		},
		"yAxis": {
			"title": _("Count"),
		},
		"series": [
			{"name": "count", "type": "bar"},
		],
	}


def get_leads_by_source(
	from_date: str | None = None,
	to_date: str | None = None,
	user: str | None = None,
	owners: list[str] | None = None,
):
	"""
	Get lead data by source for the dashboard.
	[
		{ source: 'Website', count: 120 },
		{ source: 'Referral', count: 45 },
		...
	]
	"""
	if not from_date or not to_date:
		from_date = frappe.utils.get_first_day(from_date or frappe.utils.nowdate())
		to_date = frappe.utils.get_last_day(to_date or frappe.utils.nowdate())

	# Using Frappe Query Builder (safer, more maintainable)
	CRMLead = DocType("CRM Lead")

	query = (
		frappe.qb.from_(CRMLead)
		.select(IfNull(CRMLead.source, "Empty").as_("source"), Count("*").as_("count"))
		.where(Date(CRMLead.creation).between(from_date, to_date))
		.groupby(CRMLead.source)
		.orderby(Count("*"), order=frappe.qb.desc)
	)

	if (owned := owned_by(CRMLead.lead_owner, user, owners)) is not None:
		query = query.where(owned)

	result = query.run(as_dict=True)

	return {
		"data": result or [],
		"title": _("Leads by source"),
		"subtitle": _("Lead generation channel analysis"),
		"categoryColumn": "source",
		"valueColumn": "count",
	}


def get_deals_by_source(
	from_date: str | None = None,
	to_date: str | None = None,
	user: str | None = None,
	owners: list[str] | None = None,
):
	"""
	Get deal data by source for the dashboard.
	[
		{ source: 'Website', count: 120 },
		{ source: 'Referral', count: 45 },
		...
	]
	"""
	if not from_date or not to_date:
		from_date = frappe.utils.get_first_day(from_date or frappe.utils.nowdate())
		to_date = frappe.utils.get_last_day(to_date or frappe.utils.nowdate())

	# Using Frappe Query Builder
	CRMDeal = DocType("CRM Deal")

	query = (
		frappe.qb.from_(CRMDeal)
		.select(IfNull(CRMDeal.source, "Empty").as_("source"), Count("*").as_("count"))
		.where(Date(CRMDeal.creation).between(from_date, to_date))
		.groupby(CRMDeal.source)
		.orderby(Count("*"), order=frappe.qb.desc)
	)

	if (owned := owned_by(CRMDeal.deal_owner, user, owners)) is not None:
		query = query.where(owned)

	result = query.run(as_dict=True)

	return {
		"data": result or [],
		"title": _("Deals by source"),
		"subtitle": _("Deal generation channel analysis"),
		"categoryColumn": "source",
		"valueColumn": "count",
	}


def get_deals_by_territory(
	from_date: str | None = None,
	to_date: str | None = None,
	user: str | None = None,
	owners: list[str] | None = None,
):
	"""
	Get deal data by territory for the dashboard.
	[
		{ territory: 'North America', deals: 45, value: 2300000 },
		{ territory: 'Europe', deals: 30, value: 1500000 },
		...
	]
	"""
	if not from_date or not to_date:
		from_date = frappe.utils.get_first_day(from_date or frappe.utils.nowdate())
		to_date = frappe.utils.get_last_day(to_date or frappe.utils.nowdate())

	# Using Frappe Query Builder with complex aggregations
	CRMDeal = DocType("CRM Deal")

	query = (
		frappe.qb.from_(CRMDeal)
		.select(
			IfNull(CRMDeal.territory, "Empty").as_("territory"),
			Count("*").as_("deals"),
			Sum(Coalesce(CRMDeal.deal_value, 0) * IfNull(CRMDeal.exchange_rate, 1)).as_("value"),
		)
		.where(Date(CRMDeal.creation).between(from_date, to_date))
		.groupby(CRMDeal.territory)
		.orderby(Count("*"), order=frappe.qb.desc)
		.orderby(
			Sum(Coalesce(CRMDeal.deal_value, 0) * IfNull(CRMDeal.exchange_rate, 1)), order=frappe.qb.desc
		)
	)

	if (owned := owned_by(CRMDeal.deal_owner, user, owners)) is not None:
		query = query.where(owned)

	result = query.run(as_dict=True)

	return {
		"data": result or [],
		"title": _("Deals by territory"),
		"subtitle": _("Geographic distribution of deals and revenue"),
		"xAxis": {
			"title": _("Territory"),
			"key": "territory",
			"type": "category",
		},
		"yAxis": {
			"title": _("Number of deals"),
		},
		"y2Axis": {
			"title": _("Deal value") + f" ({get_base_currency_symbol()})",
		},
		"series": [
			{"name": "deals", "type": "bar"},
			{"name": "value", "type": "line", "showDataPoints": True, "axis": "y2"},
		],
	}


def get_deals_by_salesperson(
	from_date: str | None = None,
	to_date: str | None = None,
	user: str | None = None,
	owners: list[str] | None = None,
):
	"""
	Get deal data by salesperson for the dashboard.
	[
		{ salesperson: 'John Smith', deals: 45, value: 2300000 },
		{ salesperson: 'Jane Doe', deals: 30, value: 1500000 },
		...
	]
	"""
	if not from_date or not to_date:
		from_date = frappe.utils.get_first_day(from_date or frappe.utils.nowdate())
		to_date = frappe.utils.get_last_day(to_date or frappe.utils.nowdate())

	# Using Frappe Query Builder with LEFT JOIN
	CRMDeal = DocType("CRM Deal")
	User = DocType("User")

	query = (
		frappe.qb.from_(CRMDeal)
		.left_join(User)
		.on(User.name == CRMDeal.deal_owner)
		.select(
			IfNull(User.full_name, CRMDeal.deal_owner).as_("salesperson"),
			Count("*").as_("deals"),
			Sum(Coalesce(CRMDeal.deal_value, 0) * IfNull(CRMDeal.exchange_rate, 1)).as_("value"),
		)
		.where(Date(CRMDeal.creation).between(from_date, to_date))
		.groupby(CRMDeal.deal_owner)
		.orderby(Count("*"), order=frappe.qb.desc)
		.orderby(
			Sum(Coalesce(CRMDeal.deal_value, 0) * IfNull(CRMDeal.exchange_rate, 1)), order=frappe.qb.desc
		)
	)

	if (owned := owned_by(CRMDeal.deal_owner, user, owners)) is not None:
		query = query.where(owned)

	result = query.run(as_dict=True)

	return {
		"data": result or [],
		"title": _("Deals by salesperson"),
		"subtitle": _("Number of deals and total value per salesperson"),
		"xAxis": {
			"title": _("Salesperson"),
			"key": "salesperson",
			"type": "category",
		},
		"yAxis": {
			"title": _("Number of deals"),
		},
		"y2Axis": {
			"title": _("Deal value") + f" ({get_base_currency_symbol()})",
		},
		"series": [
			{"name": "deals", "type": "bar"},
			{"name": "value", "type": "line", "showDataPoints": True, "axis": "y2"},
		],
	}


def get_base_currency_symbol():
	"""
	Get the base currency symbol from the system settings.
	"""
	base_currency = frappe.db.get_single_value("FCRM Settings", "currency") or "USD"
	return frappe.db.get_value("Currency", base_currency, "symbol") or ""


def get_funnel_stage_counts(from_date, to_date, user: str | None = None, owners: list | None = None) -> list:
	"""Count each deal at every stage up to the furthest it reached, so the funnel always narrows:
	a deal that skipped a stage still passed it, and a lost deal still counts where it got to."""
	reached = get_furthest_stages(from_date, to_date, user, owners)
	stages = frappe.get_all(
		"CRM Deal Status",
		filters={"type": ["in", FUNNEL_STAGE_TYPES]},
		fields=["name", "position"],
		order_by="position asc",
	)
	return [
		{"stage": stage.name, "count": sum(row.position >= stage.position for row in reached)}
		for stage in stages
	]


def get_furthest_stages(from_date, to_date, user: str | None = None, owners: list | None = None) -> list:
	"""The furthest stage position each deal created in the period reached."""
	deal = DocType("CRM Deal")
	log = DocType("CRM Status Change Log")
	status = DocType("CRM Deal Status")

	in_period = Date(deal.creation).between(from_date, to_date)
	owned = owned_by(deal.deal_owner, user, owners)
	if owned is not None:
		in_period &= owned

	def logged(column):
		return (
			frappe.qb.from_(log)
			.join(deal)
			.on(log.parent == deal.name)
			.select(log.parent.as_("deal"), log[column].as_("status"))
			.where((log.parenttype == "CRM Deal") & in_period)
		)

	# A deal's first status is logged only as `from`, so both ends of each change count.
	visits = (
		frappe.qb.from_(deal)
		.select(deal.name.as_("deal"), deal.status.as_("status"))
		.where(in_period)
		.union_all(logged("from"))
		.union_all(logged("to"))
	)
	visit_deal, visit_status = Field("deal", table=visits), Field("status", table=visits)
	return (
		frappe.qb.from_(visits)
		.join(status)
		.on(status.name == visit_status)
		.select(visit_deal, Max(status.position).as_("position"))
		.where(status.type.isin(FUNNEL_STAGE_TYPES))
		.groupby(visit_deal)
		.run(as_dict=True)
	)


_CHARTS = {
	"total_leads": get_total_leads,
	"ongoing_deals": get_ongoing_deals,
	"average_ongoing_deal_value": get_average_ongoing_deal_value,
	"won_deals": get_won_deals,
	"average_won_deal_value": get_average_won_deal_value,
	"average_deal_value": get_average_deal_value,
	"average_time_to_close_a_lead": get_average_time_to_close_a_lead,
	"average_time_to_close_a_deal": get_average_time_to_close_a_deal,
	"sales_trend": get_sales_trend,
	"forecasted_revenue": get_forecasted_revenue,
	"funnel_conversion": get_funnel_conversion,
	"deals_by_stage_axis": get_deals_by_stage_axis,
	"deals_by_stage_donut": get_deals_by_stage_donut,
	"lost_deal_reasons": get_lost_deal_reasons,
	"leads_by_source": get_leads_by_source,
	"deals_by_source": get_deals_by_source,
	"deals_by_territory": get_deals_by_territory,
	"deals_by_salesperson": get_deals_by_salesperson,
}
