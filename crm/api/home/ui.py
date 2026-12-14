import frappe

from crm.api.discovery import ui_only
from crm.fcrm.doctype.crm_dashboard import brief
from crm.fcrm.doctype.crm_dashboard.ask_flow import flow_available, start_flow_chat
from crm.fcrm.doctype.crm_dashboard.home_layout import HomeLayout, RoleDefault
from crm.fcrm.doctype.crm_dashboard.home_scope import Mine
from crm.fcrm.doctype.crm_dashboard.home_widgets import RepliesWaiting
from crm.fcrm.doctype.crm_task.rules import FOLLOW_UP_DOCTYPES
from crm.utils import sales_user_only


@frappe.whitelist(methods=["GET"])
@ui_only
@frappe.read_only()
@sales_user_only
def get_layout() -> dict:
	"""Return the user's Home layout: layout, is_default and role.

	A user with no saved layout gets their role's default.
	"""
	return HomeLayout().get()


@frappe.whitelist(methods=["POST"])
@ui_only
@sales_user_only
def save_layout(layout: list[dict]) -> dict:
	"""Save the user's Home layout; return it as get_layout does.

	layout: the widgets, each with name, config and layout (x, y, w, h).
	"""
	return HomeLayout().save(layout)


@frappe.whitelist(methods=["POST"])
@ui_only
@sales_user_only
def reset_layout() -> dict:
	"""Drop the user's saved Home layout; return their role's default."""
	return HomeLayout().reset()


@frappe.whitelist(methods=["GET"])
@ui_only
@frappe.read_only()
def get_default_layout(role: str) -> dict:
	"""Return a role's default Home layout: layout, is_default and role.

	Only System Managers.
	role: agent or manager.
	"""
	frappe.only_for("System Manager")
	return RoleDefault(role).get()


@frappe.whitelist(methods=["POST"])
@ui_only
def save_default_layout(role: str, layout: list[dict]) -> dict:
	"""Save a role's default Home layout; return it as get_default_layout does.

	Only System Managers.
	role: agent or manager.
	layout: the widgets, each with name, config and layout (x, y, w, h).
	"""
	frappe.only_for("System Manager")
	return RoleDefault(role).save(layout)


@frappe.whitelist(methods=["POST"])
@ui_only
def reset_default_layout(role: str) -> dict:
	"""Drop a role's saved default Home layout; return the built-in one.

	Only System Managers.
	role: agent or manager.
	"""
	frappe.only_for("System Manager")
	return RoleDefault(role).reset()


@frappe.whitelist(methods=["POST"])
@ui_only
@sales_user_only
def set_brief_tab(tab: str) -> None:
	"""Remember the brief tab the user last opened.

	tab: mine or team.
	"""
	brief.set_brief_tab(frappe.session.user, tab)


@frappe.whitelist(methods=["POST"])
@ui_only
@sales_user_only
def set_brief_doctype(doctype: str) -> None:
	"""Remember which records the user's brief covers.

	doctype: Lead, Deal or Both.
	"""
	brief.set_brief_doctype(frappe.session.user, doctype)


@frappe.whitelist(methods=["GET"])
@ui_only
@frappe.read_only()
@sales_user_only
def get_brief_count(tab: str) -> int:
	"""Return the headline count of a brief tab.

	tab: mine or team.
	"""
	return brief.get_brief_count(frappe.session.user, tab)


@frappe.whitelist(methods=["GET"])
@ui_only
@frappe.read_only()
@sales_user_only
def get_brief_records(tab: str, kind: str, doctype: str | None = None, member: str | None = None) -> list:
	"""Return the record names behind one line of the brief.

	tab: mine or team.
	kind: tasks or conversations; on the team tab also behind or overdue.
	doctype: CRM Lead or CRM Deal, for a line that splits by doctype.
	member: a team member's user ID, for a team line about one member.
	"""
	return brief.get_brief_records(frappe.session.user, tab, kind, doctype, member)


@frappe.whitelist(methods=["GET"])
@ui_only
@frappe.read_only()
@sales_user_only
def get_ask_flow() -> dict:
	"""Return whether Flow can chat (available) and the user's replies_waiting count."""
	mine = Mine(frappe.session.user)
	return {
		"available": flow_available(),
		"replies_waiting": RepliesWaiting(FOLLOW_UP_DOCTYPES, mine).count(),
	}


@frappe.whitelist(methods=["POST"])
@ui_only
@sales_user_only
def ask_flow(message: str) -> dict:
	"""Start a Flow chat with a message; return its session.

	message: the user's first message.
	"""
	return {"session": start_flow_chat(message)}
