"""The first-run setup progress, kept in hidden FCRM Settings fields."""

from typing import Literal

import frappe
from frappe import _
from frappe.utils import cint
from frappe.utils.telemetry import capture

SetupMode = Literal["flow", "guided"]
Step = Literal["website", "channels", "email", "form", "import", "team", "owners", "pipeline"]
StepStatus = Literal["done", "skipped"]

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
		self.steps = frappe.parse_json(values.setup_steps or "{}")

	def as_dict(self) -> dict:
		return {
			"setup_completed": self.completed,
			"setup_mode": self.mode,
			"setup_flow_session": self.flow_session,
			"setup_steps": self.steps,
		}

	def start(self, mode: SetupMode, flow_session: str | None) -> None:
		"""Store the mode and Flow session. Guided Setup queues demo data; the Flow path has none."""
		if self.completed:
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

	def complete(self) -> None:
		self.completed = True
		frappe.db.set_single_value("FCRM Settings", "setup_completed", 1)
		self.capture("setup_finished")

	def capture(self, event: str, **properties) -> None:
		if self.mode == "flow":
			capture(event, "crm", properties={**properties, "setup_mode": self.mode})


def check_own_session(flow_session: str) -> None:
	if frappe.db.get_value("Flow Session", flow_session, "owner") != frappe.session.user:
		frappe.throw(_("Flow Session {0} is not yours").format(flow_session), frappe.PermissionError)
