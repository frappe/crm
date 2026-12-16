import frappe
from frappe import _

from crm.api.dashboard import charts, insights, ui
from crm.api.dashboard.chart_options import get_all_chart_options, get_chart_resolver
from crm.api.deprecation import moved_to
from crm.utils import sales_user_only


@frappe.whitelist(methods=["GET", "POST"])
@frappe.read_only()
@sales_user_only
def get_chart(
	name: str,
	type: str | None = None,
	from_date: str | None = None,
	to_date: str | None = None,
	user: str | None = None,
) -> dict:
	"""Return one dashboard chart's data for the dates, or an error.

	A Sales User always gets their own figures, and a manager placed in the sales hierarchy
	their team's. Dates default to the current month. Chart names
	come from crm.api.dashboard.ui.get_chart_options, such as won_deals, sales_trend or
	leads_by_source.
	name: the chart name.
	type: not used; kept for older callers.
	from_date: the first day, as YYYY-MM-DD.
	to_date: the last day, as YYYY-MM-DD.
	user: a user ID to show one person's figures; managers only. With the sales hierarchy on,
	only users from crm.api.dashboard.ui.get_dashboard_users.
	"""
	options = get_all_chart_options()
	valid_chart_names = {option["value"] for values in options.values() for option in values}
	resolver = get_chart_resolver(name) if name in valid_chart_names else None
	if not resolver:
		return {"error": _("Invalid chart name")}

	from_date, to_date = ui.month_by_default(from_date, to_date)
	user, owners = ui.get_dashboard_scope(user)
	data = ui.get_chart_data(resolver, from_date, to_date, user, owners)
	if data is None:
		return {"error": _("This chart can't show your team's figures")}
	return data


def __getattr__(name: str):
	"""Chart and Insights helpers lived in this module before; their import paths keep working."""
	for module in (charts, insights):
		if hasattr(module, name):
			return getattr(module, name)
	raise AttributeError(f"module {__name__!r} has no attribute {name!r}")


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(ui.get_dashboard)
def get_dashboard(from_date: str | None = None, to_date: str | None = None, user: str | None = None):
	return ui.get_dashboard(from_date, to_date, user)


@frappe.whitelist(methods=["POST"])
@moved_to(ui.reset_to_default)
def reset_to_default():
	return ui.reset_to_default()


@frappe.whitelist(methods=["POST"])
@moved_to(ui.customize_insights_dashboard)
def customize_insights_dashboard(dashboard: str) -> dict:
	return ui.customize_insights_dashboard(dashboard)


@frappe.whitelist(methods=["POST"])
@moved_to(ui.reset_insights_dashboard)
def reset_insights_dashboard(dashboard: str) -> str:
	return ui.reset_insights_dashboard(dashboard)


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(ui.get_insights_dashboards)
def get_insights_dashboards() -> dict:
	return ui.get_insights_dashboards()


@frappe.whitelist(methods=["POST"])
@moved_to(ui.pick_insights_dashboard)
def pick_insights_dashboard(dashboard: str) -> None:
	return ui.pick_insights_dashboard(dashboard)
