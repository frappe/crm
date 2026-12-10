import frappe

from crm.install import add_insights_roles


def execute():
	"""Sites that installed Insights before CRM gave its roles on install."""
	if "insights" in frappe.get_installed_apps():
		add_insights_roles()
