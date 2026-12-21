"""The first-run setup progress, kept in hidden FCRM Settings fields."""

from typing import Literal, get_args

import frappe
from frappe import _
from frappe.utils import cint
from frappe.utils.telemetry import capture

from crm.api.me import CRM_ALLOWED_ROLES
from crm.api.setup.setup_draft import clear_draft

SetupMode = Literal["flow", "guided"]
Step = Literal[
	"sample_data",
	"website",
	"channels",
	"email",
	"form",
	"import",
	"team",
	"owners",
	"pipeline",
	"lead_statuses",
	"lead_sources",
	"lost_reasons",
]
# off: a lead channel the Channels step did not pick, so it is not a to-do
StepStatus = Literal["done", "skipped", "off"]

# the step names guided Setup's events use, so both funnels line up
TELEMETRY_STEPS = {
	"website": "set_brand",
	"email": "connect_email",
	"form": "bring_leads",
	"import": "bring_leads",
	"team": "invite_team",
	"owners": "lead_owners",
	"pipeline": "deal_stages",
}


class SetupProgress:
	"""Mode, Flow session and step statuses of the first-run setup.

	Telemetry is sent from here on the Flow path only: guided Setup's page sends its own.
	"""

	def __init__(self, for_update: bool = False):
		# raw values: a cast reads an empty Datetime as 0001-01-01
		values = frappe.db.get_singles_dict("FCRM Settings", for_update=for_update)
		self.completed = bool(cint(values.setup_completed))
		self.started_on = values.setup_started_on or None
		self.mode = values.setup_mode or None
		self.flow_session = values.setup_flow_session or None
		steps = frappe.parse_json(values.setup_steps or "{}")
		self.steps = steps if isinstance(steps, dict) else {}

	def as_dict(self) -> dict:
		return {
			"setup_completed": self.completed,
			"setup_mode": self.mode,
			"setup_flow_session": self.own_flow_session,
			"setup_steps": self.steps,
			"setup_left": self.left,
		}

	@property
	def own_flow_session(self) -> str | None:
		"""The stored Flow session when the user owns it. Another admin cannot read that chat, so
		their own starts on their first message, and start() stores it for the site."""
		if (
			self.flow_session
			and frappe.db.get_value("Flow Session", self.flow_session, "owner") == frappe.session.user
		):
			return self.flow_session
		return None

	@property
	def left(self) -> list[str]:
		"""The steps still to do: those with no status while setup is pending or on the Flow path (setup
		skipped from the welcome ends with every step unanswered), and the email, web form and team
		steps the user put off until their records exist. A lead channel counts once Channels
		is answered. A skipped import or website is an answer, not a to-do. Sample data and Ready's
		next steps (OPTIONAL_STEPS) are never left."""
		left = []
		keeps_unanswered = not self.completed or self.mode == "flow"
		for step in get_args(Step):
			if step in OPTIONAL_STEPS:
				continue
			status = self.steps.get(step)
			if status is None and keeps_unanswered and (step not in BRANCHES or "channels" in self.steps):
				left.append(step)
			elif status == "skipped" and step in DONE_ELSEWHERE and not DONE_ELSEWHERE[step]():
				left.append(step)
		return left

	def start(self, mode: SetupMode, flow_session: str | None) -> None:
		"""Store the mode and Flow session. Guided Setup queues demo data; the Flow path has none.

		After completion only the Flow path's session may change: the setup chat reopened from Home
		starts a new one on the first typed message."""
		if self.completed and (mode != "flow" or self.mode != "flow" or not flow_session):
			frappe.throw(_("Setup is already complete"))
		if mode == "flow" and flow_session:
			check_own_session(flow_session)
		changed = mode != self.mode
		self.mode = mode
		self.flow_session = (flow_session or self.flow_session) if mode == "flow" else None
		frappe.db.set_single_value(
			"FCRM Settings", {"setup_mode": self.mode, "setup_flow_session": self.flow_session}
		)
		if changed and mode == "guided":
			from crm.demo.data import queue_demo_data

			queue_demo_data()
		if changed:
			self.capture("setup_started")

	def reopen(self) -> None:
		"""Back to the welcome: no mode and no Flow session. Steps stay."""
		if self.completed:
			frappe.throw(_("Setup is already complete"))
		self.mode = self.flow_session = None
		frappe.db.set_single_value("FCRM Settings", {"setup_mode": None, "setup_flow_session": None})

	def set_step(self, step: Step, status: StepStatus) -> None:
		self.steps[step] = status
		frappe.db.set_single_value("FCRM Settings", "setup_steps", frappe.as_json(self.steps, indent=None))
		if step in TELEMETRY_STEPS:
			event = "setup_step_completed" if status == "done" else "setup_step_skipped"
			self.capture(event, step=TELEMETRY_STEPS[step])

	def complete(self, skipped: bool = False) -> None:
		"""Setup ends once; "Open your CRM" after the steps left were done ends nothing new."""
		if self.completed:
			return
		clear_draft()
		self.completed = True
		frappe.db.set_single_value("FCRM Settings", "setup_completed", 1)
		self.capture("setup_skipped" if skipped else "setup_finished")

	def capture(self, event: str, **properties) -> None:
		if self.mode == "flow":
			capture(event, "crm", properties={**properties, "setup_mode": self.mode})


def check_own_session(flow_session: str) -> None:
	if frappe.db.get_value("Flow Session", flow_session, "owner") != frappe.session.user:
		frappe.throw(_("Flow Session {0} is not yours").format(flow_session), frappe.PermissionError)


def has_inbox() -> bool:
	return bool(frappe.db.exists("Email Account", {"enable_incoming": 1}))


def has_web_form() -> bool:
	from crm.api.settings.web_forms import ALLOWED_DOCTYPES, FORM_MODULE

	filters = {"module": FORM_MODULE, "doc_type": ["in", ALLOWED_DOCTYPES], "crm_published": 1}
	return bool(frappe.db.exists("Web Form", filters))


def has_team() -> bool:
	"""Someone is invited, or a second enabled user has a CRM role. Sample data's users are no team."""
	from crm.demo.users import demo_user_ids

	if frappe.db.exists("CRM Invitation", {"status": "Pending"}):
		return True
	user = frappe.qb.DocType("User")
	has_role = frappe.qb.DocType("Has Role")
	users = (
		frappe.qb.from_(user)
		.join(has_role)
		.on((has_role.parent == user.name) & (has_role.parenttype == "User"))
		.select(user.name)
		.distinct()
		.where(has_role.role.isin(CRM_ALLOWED_ROLES))
		.where(user.enabled == 1)
		.where(user.name.notin(["Administrator", "Guest", *demo_user_ids().values()]))
		.limit(2)
		.run(pluck=True)
	)
	return len(users) > 1


# a put-off step that is done another way (in Settings, say) is no longer left
DONE_ELSEWHERE = {"email": has_inbox, "form": has_web_form, "team": has_team}
BRANCHES = ("email", "form", "import")
# never a setup to-do: the sample data answer, and Ready's next steps (an `extra` piece in steps.js)
OPTIONAL_STEPS = ("sample_data", "pipeline", "lead_statuses", "lead_sources", "lost_reasons")
