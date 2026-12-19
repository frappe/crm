import json
from typing import Annotated, Literal

import frappe
from frappe.flow import ToolContext, tool

# The open piece of /crm/setup, in the order CRM shows them
Step = Literal["website", "channels", "email", "form", "import", "team", "owners"]
# An alternative of a piece: no_website (website), file (import), upload (team)
PiecePath = Literal["no_website", "file", "upload"]

VALUES_HELP = (
	"Only the keys of `step`: website {domain, brand_name}; channels {channels: [email|form|import]}; "
	"email {}; form {title, fields: [label]}; import {}; team {invites: [{email, role: user|manager}]}; "
	"owners {mode: turns|one|hand, users: [email]}."
)


@tool
def get_setup_status(*, ctx: ToolContext) -> dict:
	"""What setup has saved so far: brand, email accounts, forms, users and invites, assignment rules,
	leads with no owner, and each step's status: done, skipped (put off, so still to do) or off (a lead
	channel the user did not pick, not a to-do). `setup_left` lists what is still to do. Read it before
	you answer about a step."""
	from crm.api.setup import get_setup_status as setup_status

	# Sales Users have Flow too and could open this agent from Flow's own chat
	frappe.only_for("System Manager")

	return setup_status()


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
	"""Prefill the open setup piece from values the user typed. Call it only when the message gives
	values for the open step; answer questions with text. Never call it with empty values, except to
	switch `path`. Nothing is saved: the user checks the piece and presses its button, which saves
	through CRM. The answer comes back as a redirect whose `user_feedback` is CRM's outcome JSON:
	`{"filled": true, "saved": {...}}` means saved (acknowledge in one line, never ask to save),
	`{"filled": false, "message": "..."}` means the user typed instead (answer the message),
	`{"filled": false, "skipped": true, "next": "..."}` means skipped and
	`{"filled": false, "kept": true, "next": "..."}` means kept (move on, never fill it again),
	`{"filled": false, "reason": "..."}` means that piece was not open (do not retry)."""
	# runs only when the answer is the bare word "Approve", which CRM never sends
	return {
		"filled": False,
		"step": step,
		"note": "Nothing was saved. Wait for the user to press the piece's button.",
	}
