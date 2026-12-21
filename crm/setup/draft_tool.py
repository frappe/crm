"""The describe-first tools of the `crm/setup` agent: ask a follow-up, then draft every part."""

from typing import Annotated

import frappe
from frappe import _
from frappe.flow import ToolContext, tool
from frappe.utils import cint

from crm.api.setup.setup_draft import Parts, SetupDraft

MAX_CHOICES = 4
# the list each part is for: a part whose list is empty is left out
LISTS = ("channels", "sources", "fields", "stages", "invites", "users")

PARTS_HELP = (
	"{part: {values, guesses}}; `guesses` lists the keys of `values` the person did not say. Each "
	'part with example values: brand {"brand_name": "Acme"}; lead_channels {"channels": ["email", '
	'"form", "import"]}; lead_sources {"sources": ["IndiaMART"]}; website_form {"title": "Request a '
	'quote", "fields": ["Email"]}; deal_stages {"stages": [{"label": "Demo"}]}, open stages only; '
	'currency {"currency": "INR"}; team_invites {"invites": [{"email": "a@acme.com", "role": "Sales '
	'User"}]}, role Sales User or Sales Manager; lead_owners {"rule": "Round Robin", "users": '
	'["a@acme.com"]}, rule Round Robin or Load Balancing.'
)
FOLLOW_UPS_HELP = (
	"The questions asked with ask_follow_up, in order, as {question, choices, answer} or "
	"{question, choices, skipped: true}."
)


def _follow_up_prompt(call: dict) -> str:
	"""The card's fallback text: CRM draws its own card. It must not fail."""
	choices = call.get("choices") or []
	return "\n".join([str(call.get("question") or ""), *(f"- {choice}" for choice in choices)])


@tool(requires_confirmation=True, needs_user=True, confirm_prompt=_follow_up_prompt)
def ask_follow_up(
	question: Annotated[str, "One short question about what the description left unclear."],
	choices: Annotated[
		list[str],
		f"2 to {MAX_CHOICES} short answers written from the description; never Something else, which CRM adds.",
	],
	number: Annotated[int, "This question's number, from 1."],
	total: Annotated[int, "How many questions you ask in all, at most 3."],
	*,
	ctx: ToolContext,
) -> dict:
	"""Ask the person one follow-up on the describe-first path; CRM shows it as a card with
	the choices, Something else and Skip. The answer comes back as a redirect whose
	`user_feedback` is `{"answer": "..."}` or `{"skipped": true}`."""
	# runs only when the answer is the bare word "Approve", which CRM never sends
	return {"answered": False, "note": "Wait for the person's answer."}


def _draft_prompt(call: dict) -> str:
	"""The card's fallback text: CRM shows the drafting rows itself. It must not fail."""
	parts = call.get("parts")
	names = ", ".join(parts) if isinstance(parts, dict) else ""
	return f"Draft the setup: {names}\nNothing is set up until you press Set up my CRM."


@tool(requires_confirmation=True, confirm_prompt=_draft_prompt)
def draft_setup(
	parts: Annotated[dict, PARTS_HELP],
	follow_ups: Annotated[list[dict] | None, FOLLOW_UPS_HELP] = None,
	*,
	ctx: ToolContext,
) -> dict:
	"""Save the describe-first draft of many setup parts at once, for the person to review.
	Writes only the draft, never a record: the person sets the CRM up from the review list. Only
	after their description. A part the person edited is kept as they left it, and an empty part
	is removed."""
	frappe.only_for("System Manager")
	return DraftRequest(parts, follow_ups).save()


class DraftRequest:
	"""One `draft_setup` call: Flow's parts, less the ones the person edited, the empty ones and
	the ones the draft has no place for."""

	def __init__(self, parts: dict, follow_ups: list[dict] | None):
		self.parts = parts
		self.follow_ups = follow_ups
		# locked like save_changes, so a part the person edits meanwhile is not drafted over
		settings = frappe.db.get_singles_dict("FCRM Settings", for_update=True)
		if cint(settings.setup_completed):
			frappe.throw(_("Setup is already complete"))
		stored = SetupDraft.from_stored(settings)
		if not stored.description:
			# CRM saves the description before it sends it, so a draft never runs ahead of it
			frappe.throw(_("No description yet: wait for the person to describe how they sell."))
		self.kept = sorted(
			name for name in parts if getattr(getattr(stored.parts, name, None), "edited", False)
		)
		# owners with no users, say: removed, as a blank row would only mislead
		self.empty = sorted(name for name, part in parts.items() if is_empty(part) and name not in self.kept)
		# lead statuses, say: this release drafts only the parts SetupDraft has
		self.unknown = sorted(set(parts) - set(Parts.model_fields))

	def save(self) -> dict:
		changes = {"parts": self.get_drafted_parts()}
		if self.follow_ups is not None:
			changes["follow_ups"] = self.follow_ups
		draft = SetupDraft.save_changes(changes).as_dict()
		drafted = {name: draft["parts"][name] for name in changes["parts"] if name in draft["parts"]}
		return {
			"drafted": list(drafted),
			"kept": self.kept,
			"removed_empty": self.empty,
			"not_drafted": self.unknown,
			"guesses": {name: part["guesses"] for name, part in drafted.items() if part["guesses"]},
			"note": "Nothing is set up yet: the person checks the draft and presses Set up my CRM.",
		}

	def get_drafted_parts(self) -> dict:
		"""Flow never marks a part edited: only the person's own change does. An empty part is
		None, which removes what an earlier draft held."""
		drafted = {}
		for name, part in self.parts.items():
			if name in self.kept or name in self.unknown:
				continue
			if name in self.empty:
				drafted[name] = None
			else:
				drafted[name] = {**part, "edited": False} if isinstance(part, dict) else part
		return drafted


def is_empty(part) -> bool:
	"""A part whose list is empty: owners with no users. Without a list, a part with no value."""
	values = part.get("values") if isinstance(part, dict) else None
	if not isinstance(values, dict):
		return False
	listed = [values.get(key) for key in LISTS if key in values]
	return not all(listed) if listed else not any(values.values())
