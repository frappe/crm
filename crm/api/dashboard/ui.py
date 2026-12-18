import inspect
import json

import frappe
from frappe import _

from crm.api.dashboard import digest, insights
from crm.api.dashboard.chart_options import get_all_chart_options, get_chart_resolver
from crm.fcrm.doctype.crm_dashboard.crm_dashboard import (
	MANAGER_DASHBOARD,
	create_default_manager_dashboard,
	default_manager_dashboard_layout,
)
from crm.permissions.org_hierarchy import permission_query_conditions, team_members_query
from crm.utils import sales_user_only


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
@sales_user_only
def get_dashboard(from_date: str | None = None, to_date: str | None = None, user: str | None = None) -> list:
	"""Return the manager dashboard's charts with their layout and data.

	A Sales User always sees their own figures, and a manager placed in the sales hierarchy
	their team's. Dates default to the current month.
	from_date: the first day, as YYYY-MM-DD.
	to_date: the last day, as YYYY-MM-DD.
	user: a user ID to show one person's figures; managers only, and only users from
	get_dashboard_users.
	"""
	from_date, to_date = month_by_default(from_date, to_date)
	user, owners = get_dashboard_scope(user)
	# install and migrate create it; a read never does
	saved = frappe.db.get_value("CRM Dashboard", MANAGER_DASHBOARD, "layout")
	layout = json.loads(saved or default_manager_dashboard_layout())
	for item in layout:
		resolver = get_chart_resolver(item["name"])
		item["data"] = get_chart_data(resolver, from_date, to_date, user, owners) if resolver else None
	return layout


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
@sales_user_only
def get_dashboard_users() -> list[str] | None:
	"""Return the user IDs whose dashboard figures this user may see.

	Null when any CRM user is allowed: whoever sees every lead, such as a System Manager or a
	Sales Manager outside the sales hierarchy. A Sales Manager placed in the hierarchy gets
	themselves and the users below them. A Sales User gets only themselves.
	"""
	return allowed_dashboard_users()


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
@sales_user_only
def get_chart_options() -> dict:
	"""Return the charts the Add chart dialog offers, per chart type.

	Each option has a label and a value (the chart name).

	CRM's own charts plus those other apps add through the crm_dashboard_charts hook.
	"""
	return get_all_chart_options()


@frappe.whitelist(methods=["POST"])
def reset_to_default() -> None:
	"""Put the manager dashboard back to CRM's default layout. Only System Managers."""
	frappe.only_for("System Manager", True)
	create_default_manager_dashboard(force=True)


@frappe.whitelist(methods=["POST"])
def customize_insights_dashboard(dashboard: str) -> dict:
	"""Copy a shipped Insights dashboard and show the copy in CRM.

	Returns the copy's dashboard and workbook names. Only System Managers.
	dashboard: the shipped Insights Dashboard v3 name.
	"""
	frappe.only_for("System Manager")
	return insights.customize_dashboard(dashboard)


@frappe.whitelist(methods=["POST"])
def reset_insights_dashboard(dashboard: str) -> str:
	"""Show the shipped dashboard again in place of its copy; return the shipped name.

	The copy stays in Insights. Only System Managers.
	dashboard: the customized copy's Insights Dashboard v3 name.
	"""
	frappe.only_for("System Manager")
	return insights.reset_dashboard(dashboard)


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_insights_dashboards() -> dict:
	"""Return the CRM dashboards this user may open, and the one they last picked."""
	return insights.get_dashboards()


@frappe.whitelist(methods=["POST"])
def pick_insights_dashboard(dashboard: str) -> None:
	"""Remember the Insights dashboard this user last opened, across devices.

	dashboard: the Insights Dashboard v3 name.
	"""
	frappe.defaults.set_user_default(insights.PICKED_INSIGHTS_DASHBOARD_KEY, dashboard)


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def has_outgoing_email_account() -> bool:
	"""Return whether the morning digest can be sent.

	The digest names no sender, so it needs a default outgoing account or mail settings in site config.
	"""
	return digest.has_outgoing_email_account()


def month_by_default(from_date: str | None, to_date: str | None) -> tuple:
	if from_date and to_date:
		return from_date, to_date
	return (
		frappe.utils.get_first_day(from_date or frappe.utils.nowdate()),
		frappe.utils.get_last_day(to_date or frappe.utils.nowdate()),
	)


def get_dashboard_scope(user: str | None) -> tuple[str | None, list[str] | None]:
	"""(user, owners) for the charts: one user's figures, or those of the owners this user may see.

	A Sales User always gets themselves. Owners is None when the figures need no narrowing.
	"""
	roles = frappe.get_roles()
	if "Sales Manager" not in roles and "System Manager" not in roles:
		return frappe.session.user, None
	allowed = allowed_dashboard_users()
	if not user:
		return None, allowed
	if allowed is not None and user not in allowed:
		frappe.throw(_("You can only see the figures of your own team."), frappe.PermissionError)
	return user, None


def get_chart_data(resolver, from_date, to_date, user: str | None, owners: list[str] | None):
	"""Run a chart for one user or a list of owners; None for a chart that can't narrow to owners."""
	if owners is None:
		return resolver(from_date, to_date, user)
	# charts other apps add through crm_dashboard_charts may only take a user
	if "owners" not in inspect.signature(resolver).parameters:
		return None
	return resolver(from_date, to_date, user, owners=owners)


def allowed_dashboard_users() -> list[str] | None:
	"""Same scope as the lead and deal lists: unrestricted there means any user here."""
	user = frappe.session.user
	if not permission_query_conditions(user, "CRM Lead"):
		return None
	if "Sales Manager" not in frappe.get_roles():
		return [user]
	# a restricted Sales Manager is placed in the hierarchy; the subtree holds them too
	return team_members_query(user).run(pluck=True)
