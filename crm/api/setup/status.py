import frappe
from frappe import _

from crm.api.setup.entry import is_flow_setup_eligible
from crm.api.setup.overview import get_overview
from crm.api.setup.progress import SetupMode, SetupProgress, Step, StepStatus
from crm.api.setup.website import get_suggested_website
from crm.demo.data import add_demo_data, get_demo_data_state


@frappe.whitelist(methods=["GET"])
def get_setup_status() -> dict:
	"""Return the first-run setup state and what it has made so far.

	Keys: setup_completed, setup_mode (flow, guided or null), setup_flow_session (the setup
	chat's Flow session when it is the user's own, else null),
	setup_steps ({step: done, skipped or off: a lead channel not picked}), setup_left (steps still
	to do: unanswered, or put off and not done elsewhere), flow_setup_eligible, suggested_website (the domain
	of the user's email, empty for free mail), brand (brand_name, brand_logo, favicon),
	email_accounts, forms (name, title, route, doc_type, published), users (name, full_name, role), invitations (pending: name, email, role,
	lead_owner_rule: the rule the invitee joins on accepting),
	lead_owner_rules (name, rule, disabled, users), unowned_leads (open leads with no owner),
	deal_stages (name, type, color, deals: every deal status in order, Won and Lost last),
	currency (null until set), lead_statuses (name, type, color, records, locked, fixed: in order,
	the Won and Lost ones last), lead_sources and lost_reasons (name, records: leads and deals that
	pick it, locked: why it cannot be removed or null, fixed: it cannot be renamed either),
	sample_data (none, creating, ready or failed) and sample_records (leads, deals: the sample ones
	still in the CRM), has_restart_page (a published test page at /restart-setup-testing that
	restarts setup). Lists hold at most 50 rows; deal_stages 52, lead_statuses 100.
	Sample data's users are not in users. Needs System Manager.
	"""
	frappe.only_for("System Manager")
	return {
		**get_overview(),
		"flow_setup_eligible": is_flow_setup_eligible(),
		"suggested_website": get_suggested_website(),
		"has_restart_page": has_restart_page(),
	}


RESTART_PAGE = "restart-setup-testing"


def has_restart_page() -> bool:
	"""The site keeps the test page that restarts setup. Read here, not by the page: a System
	Manager without Website Manager cannot read Web Page."""
	if "System Manager" not in frappe.get_roles():
		return False
	return bool(frappe.db.exists("Web Page", {"route": RESTART_PAGE, "published": 1}))


@frappe.whitelist(methods=["POST"])
def start_setup(setup_mode: SetupMode, flow_session: str | None = None) -> dict:
	"""Start setup in a mode, or keep its Flow session; returns the setup state.

	Calling it again with the same mode only updates the session. "guided" queues demo data;
	"flow" needs a user who may see the Flow-led setup. Needs System Manager.
	setup_mode: flow, or guided ("Set up myself" and the fallback when Flow fails).
	flow_session: the Flow Session the setup chat runs in.
	"""
	frappe.only_for("System Manager")
	if setup_mode == "flow" and not is_flow_setup_eligible():
		frappe.throw(_("The Flow-led setup is not available here"))
	progress = SetupProgress(for_update=True)
	progress.start(setup_mode, flow_session)
	return progress.as_dict()


@frappe.whitelist(methods=["POST"])
def reopen_welcome() -> dict:
	"""Go back to the Flow setup welcome; returns the setup state.

	From guided Setup or the setup chat: clears the mode and the Flow session. Steps, saved
	records and demo data stay; the setup chat asks whether to keep demo data. Needs a user
	who may see the Flow-led setup.
	"""
	frappe.only_for("System Manager")
	if not is_flow_setup_eligible():
		frappe.throw(_("The Flow-led setup is not available here"))
	progress = SetupProgress(for_update=True)
	progress.reopen()
	return progress.as_dict()


@frappe.whitelist(methods=["POST"])
def set_step(step: Step, status: StepStatus) -> dict:
	"""Mark a setup step done or skipped; returns the setup state.

	step: sample_data, website, describe, channels, email, form, import, team, owners, pipeline,
	lead_statuses, lead_sources or lost_reasons.
	status: done, skipped (put off), or off (a lead channel not picked).
	"""
	frappe.only_for("System Manager")
	progress = SetupProgress(for_update=True)
	progress.set_step(step, status)
	return progress.as_dict()


@frappe.whitelist(methods=["POST"])
def complete_setup(skip: bool = False) -> dict:
	"""Finish setup for the site; returns the setup state.

	System Managers can still reopen the setup chat from Home for steps left (setup_left).
	skip: "Skip for now" on the Flow welcome: setup ends on the Flow path with every step left.
	Needs a user who may see the Flow-led setup.
	"""
	frappe.only_for("System Manager")
	progress = SetupProgress(for_update=skip)
	if progress.completed:
		return progress.as_dict()
	if skip:
		if not is_flow_setup_eligible():
			frappe.throw(_("The Flow-led setup is not available here"))
		progress.start("flow", None)
	progress.complete(skipped=skip)
	return progress.as_dict()


@frappe.whitelist(methods=["POST"])
def add_sample_data() -> dict:
	"""Add sample leads and deals in the background; returns {"sample_data": state}.

	state is "creating" while the job runs, then crm_demo_data_ready or crm_demo_data_failed is
	published to the user; "ready" when sample data is in already. Works again after a removal
	(crm.api.settings.discard_demo_data) or a failed run. It makes 3 sample users, 12 leads,
	7 deals and their notes, tasks and calls, in about 10 seconds. Needs System Manager.
	"""
	frappe.only_for("System Manager")
	state = get_demo_data_state()
	if state in ("ready", "creating"):
		return {"sample_data": state}
	add_demo_data()
	return {"sample_data": "creating"}
