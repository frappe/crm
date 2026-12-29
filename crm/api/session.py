import frappe

from crm.api import team
from crm.api.deprecation import moved_to
from crm.api.me import CRM_ALLOWED_ROLES, get_session_role_flags  # released import path
from crm.api.team import ui as team_ui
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
@moved_to("GET /api/v2/document/CRM Organization")
def get_organizations():
	get_session_role_flags()

	organizations = frappe.qb.get_query(
		"CRM Organization",
		fields=["*"],
		order_by="name asc",
		distinct=True,
		ignore_permissions=False,
	).run(as_dict=1)

	return organizations
