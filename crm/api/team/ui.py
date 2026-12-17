import frappe

from crm.api.me import get_session_role_flags

USER_INFO_LIMIT = 200


@frappe.whitelist(methods=["GET", "POST"])
@frappe.read_only()
def get_user_info(users: list[str]) -> list[dict]:
	"""Return name, email, full_name, user_image and user_type of up to 200 users.

	The UI uses it for people in CRM activity who have no CRM role, such as comment
	authors. Needs a CRM role.
	users: User IDs or emails; entries past the first 200 are left out.
	"""
	get_session_role_flags()
	if not users:
		return []

	users = list(users)[:USER_INFO_LIMIT]
	# participants and mail senders are known by email, not by User ID
	return frappe.get_all(
		"User",
		or_filters={"name": ["in", users], "email": ["in", users]},
		fields=["name", "email", "full_name", "user_image", "user_type"],
	)
