import frappe
import frappe.client

from crm.api import team
from crm.api.deprecation import moved_to
from crm.api.team import ui as team_ui
from crm.api.team.roles import CRM_ALLOWED_ROLES, get_session_role_flags  # released import path
from crm.api.team.users import USER_FIELDS  # released import path


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(team.get_users)
def get_users(include_all: bool = False):
	return team.get_users(include_all)


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(team_ui.get_user_info)
def get_user_info(users: str | list):
	if isinstance(users, str):
		users = frappe.parse_json(users)
	return team_ui.get_user_info(users)


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(frappe.client.get_list)
def get_organizations():
	# the UI reads organizations through frappe.client.get_list, a page at a time
	get_session_role_flags()

	organizations = frappe.qb.get_query(
		"CRM Organization",
		fields=["*"],
		order_by="name asc",
		distinct=True,
	).run(as_dict=1)

	return organizations
