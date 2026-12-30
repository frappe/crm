import frappe

from crm.api.me import CRM_ALLOWED_ROLES

USER_FIELDS = [
	"name",
	"email",
	"enabled",
	"user_image",
	"first_name",
	"last_name",
	"full_name",
	"user_type",
	"language",
	"crm_availability",
	"crm_availability_changed_on",
]
ROLE_PRIORITY = ("System Manager", "Sales Manager", "Sales User", "Guest")


def get_team_users(include_all: bool) -> tuple[list, list]:
	"""(users, crm_users): the CRM users, or every enabled user when `include_all`, with their roles.

	The default query is filtered at SQL level to users with CRM roles, a handful of rows,
	so it stays fast on sites with hundreds of thousands of users.
	"""
	# the CRM user names filter the fast path and mark CRM users on the full path
	crm_user_names = set(
		frappe.get_all(
			"Has Role",
			filters={"parenttype": "User", "role": ["in", CRM_ALLOWED_ROLES]},
			pluck="parent",
			distinct=True,
		)
	)
	crm_user_names.add("Administrator")

	user_filters = {"enabled": 1}
	if not include_all:
		user_filters["name"] = ["in", list(crm_user_names)]

	users = frappe.qb.get_query(
		"User",
		fields=USER_FIELDS,
		order_by="full_name asc",
		filters=user_filters,
	).run(as_dict=1)

	if not users:
		return [], []

	roles_by_user = get_roles_by_user(None if include_all else crm_user_names)
	crm_users = add_user_details(users, roles_by_user)
	if not include_all:
		return crm_users, crm_users
	return users, crm_users


def get_session_user() -> dict:
	"""The session user as get_team_users returns them, for the page boot; empty without a CRM role."""
	name = frappe.session.user
	users = frappe.qb.get_query("User", fields=USER_FIELDS, filters={"name": name, "enabled": 1}).run(
		as_dict=1
	)
	crm_users = add_user_details(users, get_roles_by_user({name}))
	if not crm_users:
		return {}
	user = crm_users[0]
	# the page writes the boot with plain JSON, which has no datetime
	if user.crm_availability_changed_on:
		user.crm_availability_changed_on = str(user.crm_availability_changed_on)
	return user


def get_roles_by_user(user_names: set | None) -> dict[str, list[str]]:
	# an IN list of every enabled user costs more than reading all Has Role rows of users
	role_filters = {"parenttype": "User"}
	if user_names is not None:
		role_filters["parent"] = ["in", list(user_names)]
	roles_by_user = {}
	for row in frappe.get_all("Has Role", filters=role_filters, fields=["parent", "role"]):
		roles_by_user.setdefault(row.parent, []).append(row.role)
	return roles_by_user


def add_user_details(users: list, roles_by_user: dict) -> list:
	"""Set session_user, roles, role, is_telephony_agent and language on each user; return the CRM users."""
	system_language = frappe.db.get_single_value("System Settings", "language")
	# the telephony agent table is tiny; a full pluck is cheaper than an IN list
	telephony_agents = set(frappe.get_all("CRM Telephony Agent", pluck="user"))
	crm_users = []
	for user in users:
		if frappe.session.user == user.name:
			user.session_user = True
		user.roles, user.role = get_user_roles(user.name, roles_by_user)
		user.is_telephony_agent = user.name in telephony_agents
		user.language = user.language or system_language
		if user.role in CRM_ALLOWED_ROLES:
			crm_users.append(user)
	return crm_users


def get_user_roles(user: str, roles_by_user: dict) -> tuple[list[str], str]:
	# Administrator's Has Role rows may lack System Manager on some installs
	if user == "Administrator":
		return ["System Manager", "All"], "System Manager"
	# like frappe.get_roles(), with the implicit All and Guest
	roles = [*roles_by_user.get(user, []), "All", "Guest"]
	role = next((role for role in ROLE_PRIORITY if role in roles), "")
	return roles, role
