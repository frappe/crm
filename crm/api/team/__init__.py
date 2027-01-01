from typing import Literal

import frappe
from frappe import _
from frappe.utils import split_emails, validate_email_address

from crm.api.me import get_session_role_flags
from crm.api.team import roles
from crm.api.team.users import get_team_users

CRMRole = Literal["Sales User", "Sales Manager", "System Manager"]


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_users(include_all: bool = False) -> tuple[list[dict], list[dict]]:
	"""Return [all_users, crm_users]: enabled users with their CRM role.

	Both are sorted by full name. Each user has name, email, enabled, user_image, first_name, last_name, full_name,
	user_type, language, crm_availability, crm_availability_changed_on, roles, role (the
	highest of System Manager, Sales Manager, Sales User, else Guest), is_telephony_agent
	and session_user (set on the current user). crm_users holds the users with a CRM role.
	By default both lists are the CRM users. Needs a CRM role.
	include_all: all_users holds every enabled user; only a Sales Manager or System Manager gets them.
	"""
	session_roles = get_session_role_flags()
	# a query string sends "1" or "true"
	if isinstance(include_all, str):
		include_all = include_all.lower() in ("1", "true", "yes")
	return get_team_users(include_all and not session_roles["is_sales_user"])


@frappe.whitelist(methods=["POST"])
def add_existing_users(users: list[str], role: CRMRole = "Sales User") -> dict:
	"""Give existing users a CRM role, so they join the CRM.

	Returns {added, not_found}: the IDs of the users given the role, and the values that match
	no user. Fails when none match, or for Administrator, Guest or a user whose roles come from a
	Role Profile. Needs Sales Manager or System Manager; only a System Manager gives Sales
	Manager or System Manager.
	users: user IDs or emails.
	role: the role to give; default "Sales User".
	"""
	frappe.only_for(["System Manager", "Sales Manager"], True)
	is_system_manager = "System Manager" in frappe.get_roles()
	if role == "System Manager" and not is_system_manager:
		frappe.throw(_("Only System Managers can assign the System Manager role"), frappe.PermissionError)
	if role == "Sales Manager" and not is_system_manager:
		frappe.throw(_("Only System Managers can assign the Sales Manager role"), frappe.PermissionError)
	# the old crm.api.user.add_existing_users passes parsed JSON without type checks
	if not isinstance(users, list) or not all(isinstance(user, str) for user in users):
		frappe.throw(_("Users must be a list of emails or user IDs"))

	found = find_users(users)
	if not found:
		frappe.throw(_("No users found to add"))
	if set(found) & set(frappe.STANDARD_USERS):
		frappe.throw(_("Standard users can't be added"))

	for user in found:
		roles.set_crm_role(user, role)

	matched = {*found, *found.values()}
	not_found = [user for user in users if user not in matched and user.strip().lower() not in matched]
	return {"added": list(found), "not_found": not_found}


@frappe.whitelist(methods=["POST"])
def update_user_role(user: str, new_role: CRMRole) -> None:
	"""Change a CRM user's role, and the CRM roles under it.

	Needs Sales Manager or System Manager; only a System Manager gives Sales Manager or
	System Manager, or changes a System Manager. A Sales User role needs the user out of
	the sales hierarchy, or a leaf in it.
	user: the User's name.
	new_role: the new role.
	"""
	roles.set_crm_role(user, new_role)


@frappe.whitelist(methods=["POST"])
def remove_crm_roles_from_user(user: str) -> None:
	"""Remove a user from the CRM.

	Takes their CRM roles and their sales hierarchy node. Needs Sales Manager or System Manager; only a System Manager removes a System Manager.
	You cannot remove yourself.
	user: the User's name.
	"""
	roles.remove_crm_roles(user)


@frappe.whitelist(methods=["POST"])
def invite_by_email(emails: str, role: CRMRole) -> dict | None:
	"""Invite people to the CRM by email; an invitation expires after 3 days.

	Returns {existing_members, existing_invites, to_invite}: the emails that already have a
	user, those that already have a pending invitation, and those invited now. Returns None when
	`emails` holds no valid email. Needs Sales Manager or System Manager; only a System
	Manager invites a Sales Manager or System Manager.
	emails: the email addresses, separated by commas.
	role: the CRM role the invited people get.
	"""
	from crm.fcrm.doctype.crm_invitation.crm_invitation import expire_invitations, validate_can_invite

	frappe.only_for(["Sales Manager", "System Manager"], True)
	validate_can_invite(role)

	email_list = split_emails(validate_email_address(emails or "", throw=False))
	if not email_list:
		return None
	# the daily job may not have expired them yet
	expire_invitations(email_list)
	existing_members = frappe.db.get_all("User", filters={"email": ["in", email_list]}, pluck="email")
	existing_invites = frappe.db.get_all(
		"CRM Invitation",
		filters={"email": ["in", email_list], "role": ["in", roles.CRM_ALLOWED_ROLES], "status": "Pending"},
		pluck="email",
	)

	to_invite = list(set(email_list) - set(existing_members) - set(existing_invites))
	for email in to_invite:
		frappe.get_doc(doctype="CRM Invitation", email=email, role=role).insert(ignore_permissions=True)

	return {
		"existing_members": existing_members,
		"existing_invites": existing_invites,
		"to_invite": to_invite,
	}


def find_users(users: list[str]) -> dict[str, str]:
	"""Return {user ID: email} of the users whose ID or email is in `users`."""
	emails = [user.strip().lower() for user in users]
	return dict(
		frappe.get_all(
			"User",
			or_filters={"name": ("in", users), "email": ("in", emails)},
			fields=["name", "email"],
			as_list=True,
		)
	)
