import frappe
from frappe import _

from crm.fcrm.doctype.crm_dashboard.home_scope import SALES_ROLES

CRM_ALLOWED_ROLES = ["System Manager", "Sales Manager", "Sales User"]
FLOW_ROLE = "Flow User"


def get_session_role_flags():
	roles = set(frappe.get_roles())

	if not roles.intersection(set(CRM_ALLOWED_ROLES)):
		frappe.throw(_("You are not permitted to access CRM resources."), frappe.PermissionError)

	return {
		"is_system_manager": "System Manager" in roles,
		"is_sales_manager": "Sales Manager" in roles and "System Manager" not in roles,
		"is_sales_user": "Sales User" in roles
		and "Sales Manager" not in roles
		and "System Manager" not in roles,
	}


def set_crm_role(user: str, new_role: str):
	"""Give `user` `new_role` and the CRM roles under it, and take away the ones above it."""
	frappe.only_for(["System Manager", "Sales Manager"], True)
	is_system_manager = "System Manager" in frappe.get_roles()

	if new_role not in CRM_ALLOWED_ROLES:
		frappe.throw(_("Cannot assign this role"))

	user_doc = frappe.get_doc("User", user)
	validate_no_role_profile(user_doc)
	add_flow_role_on_joining(user_doc)
	target_is_system_manager = "System Manager" in [d.role for d in user_doc.roles]

	if new_role == "System Manager" and not is_system_manager:
		frappe.throw(_("Only System Managers can assign the System Manager role"), frappe.PermissionError)

	if target_is_system_manager and not is_system_manager:
		frappe.throw(_("Only System Managers can modify other System Managers"), frappe.PermissionError)

	if new_role == "Sales Manager" and not is_system_manager:
		frappe.throw(_("Only System Managers can assign the Sales Manager role"), frappe.PermissionError)

	if new_role == "System Manager":
		user_doc.append_roles("System Manager", "Sales Manager", "Sales User")
		user_doc.set("block_modules", [])
	if new_role == "Sales Manager":
		user_doc.append_roles("Sales Manager", "Sales User")
		remove_roles(user_doc, "System Manager")
	if new_role == "Sales User":
		validate_not_a_manager_in_hierarchy(user)
		user_doc.append_roles("Sales User")
		remove_roles(user_doc, "Sales Manager", "System Manager")
		update_module_in_user(user_doc, "FCRM")

	user_doc.save(ignore_permissions=True)


def remove_crm_roles(user: str):
	"""Take the CRM roles away from `user` and drop them from the sales hierarchy."""
	frappe.only_for(["System Manager", "Sales Manager"], True)

	if user == frappe.session.user:
		frappe.throw(_("You cannot remove yourself."), frappe.PermissionError)

	user_doc = frappe.get_doc("User", user)
	roles = [d.role for d in user_doc.roles]
	current_user_is_system_manager = "System Manager" in frappe.get_roles()

	if "System Manager" in roles and not current_user_is_system_manager:
		frappe.throw(_("Only System Managers can modify other System Managers"), frappe.PermissionError)

	validate_no_role_profile(user_doc)

	remove_roles(user_doc, "Sales User", "Sales Manager")
	if "System Manager" in roles and current_user_is_system_manager:
		remove_roles(user_doc, "System Manager")
		update_module_in_user(user_doc, "FCRM")

	user_doc.save(ignore_permissions=True)

	node_name = frappe.db.get_value("CRM Sales Hierarchy", {"user": user}, "name")
	if node_name:
		frappe.delete_doc("CRM Sales Hierarchy", node_name, ignore_permissions=True)

	frappe.msgprint(_("User {0} has been removed from CRM roles.").format(user))


def validate_not_a_manager_in_hierarchy(user: str):
	node = frappe.db.get_value("CRM Sales Hierarchy", {"user": user}, ["name", "reports_to"], as_dict=True)
	if not node:
		return
	has_reports = frappe.db.exists("CRM Sales Hierarchy", {"reports_to": node.name})
	if has_reports or not node.reports_to:
		frappe.throw(_("Remove this user from the sales hierarchy before changing their role to Sales User"))


def validate_no_role_profile(user_doc):
	"""
	Throw if the user's roles are governed by a Role Profile.
	User.validate() re-derives `roles` from the assigned Role Profile on every save,
	so any role appended or removed here would be silently reverted.
	"""
	if user_doc.get("role_profiles") or user_doc.get("role_profile_name"):
		frappe.throw(
			_("Roles of user {0} are managed by a Role Profile. Update the Role Profile instead.").format(
				frappe.bold(user_doc.name)
			),
			title=_("Role Profile Assigned"),
		)


def add_flow_role_on_joining(user_doc):
	"""Flow is on for everyone who joins the CRM. Only joining gives the role, so a user an admin
	took it from does not get it back on a later role change. Frappe v16 has no Flow."""
	joining = not any(row.role in SALES_ROLES for row in user_doc.roles)
	if joining and frappe.db.exists("Role", FLOW_ROLE):
		user_doc.append_roles(FLOW_ROLE)


def remove_roles(self, *roles):
	existing_roles = {d.role: d for d in self.get("roles")}
	for role in roles:
		if role in existing_roles:
			self.get("roles").remove(existing_roles[role])


def update_module_in_user(user, module):
	block_modules = frappe.get_all(
		"Module Def",
		fields=["name as module"],
		filters={"name": ["!=", module]},
	)

	if block_modules:
		user.set("block_modules", block_modules)
