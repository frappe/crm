import frappe

from crm.api.discovery import ui_only
from crm.api.me import get_session_role_flags

USER_INFO_LIMIT = 200


@frappe.whitelist(methods=["GET", "POST"])
@ui_only
@frappe.read_only()
def get_user_info(users: list[str]) -> list[dict]:
	"""Return name, email, full_name, user_image and user_type of up to 200 users.

	The UI uses it for people in CRM activity who have no CRM role, such as comment
	authors. Needs a CRM role.
	users: the User names; names past the first 200 are left out.
	"""
	get_session_role_flags()
	if not users:
		return []

	return frappe.get_all(
		"User",
		filters={"name": ["in", list(users)[:USER_INFO_LIMIT]]},
		fields=["name", "email", "full_name", "user_image", "user_type"],
	)
