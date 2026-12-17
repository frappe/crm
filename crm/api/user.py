import frappe

from crm.api import team
from crm.api.deprecation import moved_to
from crm.api.me import ui as me_ui
from crm.api.me.ui import validate_password_strength  # released import path
from crm.api.team.roles import (  # released import path
	FLOW_ROLE,
	add_flow_role_on_joining,
	remove_roles,
	update_module_in_user,
	validate_no_role_profile,
)


@frappe.whitelist(methods=["POST"])
@moved_to(me_ui.change_password)
def change_password(old_password: str, new_password: str):
	return me_ui.change_password(old_password, new_password)


@frappe.whitelist(methods=["POST"])
@moved_to(team.add_existing_users)
def add_existing_users(users: str | list, role: str = "Sales User"):
	return team.add_existing_users(frappe.parse_json(users), role)


@frappe.whitelist(methods=["POST"])
@moved_to(team.update_user_role)
def update_user_role(user: str, new_role: str):
	team.update_user_role(user, new_role)


@frappe.whitelist(methods=["POST"])
@moved_to(team.remove_crm_roles_from_user)
def remove_crm_roles_from_user(user: str):
	team.remove_crm_roles_from_user(user)
