"""Who sees the Flow-led setup instead of guided Setup."""

import frappe

from crm.api.setup.progress import SetupProgress
from crm.www.crm import will_see_guided_setup

SETUP_AGENT = "crm/setup"


def is_flow_setup_eligible() -> bool:
	"""The user is a new site's first System Manager, Flow can chat, and setup is pending, or
	complete with steps left on the Flow path (Home's "Continue" opens the setup chat again).

	Old sites have no `setup_started_on`, so they keep guided Setup.
	"""
	if "System Manager" not in frappe.get_roles():
		return False
	progress = SetupProgress()
	if not progress.started_on:
		return False
	if progress.completed and (progress.mode != "flow" or not progress.left):
		return False
	return frappe.session.user == get_first_system_manager() and is_flow_available()


def get_flow_setup_left() -> list[str]:
	"""The steps left for Home's setup line: for the user who may open the setup chat, on the Flow
	path only. Guided Setup keeps no steps."""
	if "System Manager" not in frappe.get_roles():
		return []
	progress = SetupProgress()
	if progress.mode != "flow" or not progress.left:
		return []
	return progress.left if is_flow_setup_eligible() else []


def should_queue_demo_data() -> bool:
	"""Demo data fills the whole site, so a new site's own state decides, not the user.

	A new site whose first System Manager can pick Flow waits for `start_setup("guided")`.
	"""
	if not will_see_guided_setup():
		return False
	progress = SetupProgress()
	if not progress.started_on or progress.mode == "guided":
		return True
	return not progress.mode and not is_setup_agent_ready()


def fall_back_to_guided_setup() -> None:
	"""A site that began the Flow path and lost Flow (key removed, model gone) goes on in guided
	Setup, as `start_setup("guided")` does. The site's agent decides, not the user, so another
	admin opening the page cannot end the first admin's Flow setup."""
	if not will_see_guided_setup():
		return
	progress = SetupProgress(for_update=True)
	if progress.mode == "flow" and not is_setup_agent_ready():
		progress.start("guided", None)


def get_first_system_manager() -> str | None:
	"""The enabled System Manager made first, Administrator left out."""
	user = frappe.qb.DocType("User")
	has_role = frappe.qb.DocType("Has Role")
	rows = (
		frappe.qb.from_(user)
		.join(has_role)
		.on((has_role.parent == user.name) & (has_role.parenttype == "User"))
		.select(user.name)
		.where(has_role.role == "System Manager")
		.where(user.enabled == 1)
		.where(user.name.notin(["Administrator", "Guest"]))
		.orderby(user.creation)
		.limit(1)
		.run(pluck=True)
	)
	return rows[0] if rows else None


def is_flow_available() -> bool:
	"""The setup agent can answer and the user may chat."""
	return is_setup_agent_ready() and frappe.has_permission("Flow Session", "create")


def is_setup_agent_ready() -> bool:
	"""Flow is installed, the setup agent is on and its model can answer."""
	try:
		from frappe.flow.lib.model import agent_model, usable_chat_models
	except ImportError:
		return False
	if not frappe.db.get_value("Flow Agent", SETUP_AGENT, "enabled"):
		return False
	return agent_model(SETUP_AGENT) in usable_chat_models()
