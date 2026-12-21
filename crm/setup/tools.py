import json
from typing import Annotated, Literal

import frappe
from frappe.flow import ToolContext, tool

# The open piece of /crm/setup, in the order CRM shows them
Step = Literal[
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
# An alternative of a piece: no_website (website), file (import), upload (team)
PiecePath = Literal["no_website", "file", "upload"]

VALUES_HELP = (
	"Only the keys of `step`: website {domain, brand_name}; channels {channels: [email|form|import]}; "
	"email {}; form {title, fields: [label]}; import {}; team {invites: [{email, role: user|manager}]}; "
	"owners {mode: turns|one|hand, users: [email]}; "
	"pipeline {deal_stages: [label], currency: ISO code such as USD}; lead_statuses {lead_statuses: [label]}; "
	"lead_sources {lead_sources: [label]}; lost_reasons {lost_reasons: [label]}."
)


@tool
def get_setup_status(
	step: Annotated[Step | None, "Only this step's part. Leave it out for everything."] = None,
	*,
	ctx: ToolContext,
) -> dict:
	"""What setup has saved so far, and each step's status: done, skipped (put off) or off (a lead
	channel not picked). With `step`, only that step's part: brand (website), email accounts (email),
	forms (form), users and invites (team), users, assignment rules and leads with no owner (owners),
	deal stages and currency (pipeline), and each list's rows (lead_statuses, lead_sources, lost_reasons).
	The other steps have only their status. Without it, all of them, and `setup_left`: what is still
	to do."""
	from crm.api.setup.overview import get_step_overview
	from crm.api.setup.status import get_setup_status as setup_status

	# Sales Users have Flow too and could open this agent from Flow's own chat
	frappe.only_for("System Manager")

	return get_step_overview(step) if step else setup_status()


def _confirm_prompt(call: dict) -> str:
	"""The card's text. CRM draws its own piece, so this is only a fallback, and it must not fail:
	a failed prompt makes the harness drop `needs_user`."""
	values = json.dumps(call.get("values") or {}, default=str)
	return f"Fill the {call.get('step') or 'open'} piece\n{values}"


@tool(requires_confirmation=True, needs_user=True, confirm_prompt=_confirm_prompt)
def fill_piece(
	step: Annotated[Step, "The piece open now. Never another step."],
	values: Annotated[dict, VALUES_HELP],
	path: Annotated[PiecePath | None, "Switch the piece to this alternative."] = None,
	*,
	ctx: ToolContext,
) -> dict:
	"""Prefill the open setup piece from values the user typed; answer questions with text. Never
	call it with empty values, except to switch `path`. Nothing is saved: the user checks the piece and
	presses its button. A typed answer comes back as a redirect whose `user_feedback` is
	`{"filled": false, "message": "..."}`; a finished piece comes back cancelled (done, never fill it again)."""
	# runs only when the answer is the bare word "Approve", which CRM never sends
	return {
		"filled": False,
		"step": step,
		"note": "Nothing was saved. Wait for the user to press the piece's button.",
	}
