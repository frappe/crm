"""The describe-first setup draft, kept in the hidden FCRM Settings field `setup_draft`."""

from typing import Annotated, Generic, Literal, TypeVar

import frappe
from frappe import _
from frappe.utils import validate_email_address
from pydantic import (
	AfterValidator,
	BaseModel,
	ConfigDict,
	Field,
	StringConstraints,
	ValidationError,
	model_validator,
)

from crm.api.team import CRMRole

MAX_ROWS = 50
MAX_ERRORS = 5

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=140)]
Url = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]
Rows = Annotated[list[Name], Field(max_length=MAX_ROWS)]


def check_email(email: str) -> str:
	if not validate_email_address(email):
		raise ValueError(f"{email} is not an email address")
	return email


def check_currency(currency: str) -> str:
	if not frappe.db.exists("Currency", currency):
		raise ValueError(f"Currency {currency} does not exist")
	return currency


def check_file(file_url: str) -> str:
	if not frappe.db.exists("File", {"file_url": file_url}):
		raise ValueError(f"No File has the URL {file_url}")
	return file_url


class Strict(BaseModel):
	model_config = ConfigDict(extra="forbid", strict=True)


class BrandValues(Strict):
	brand_name: Name | None = None
	brand_logo: Url | None = None
	favicon: Url | None = None


class LeadChannelsValues(Strict):
	channels: Annotated[list[Literal["email", "form", "import"]], Field(max_length=3)] | None = None


class LeadSourcesValues(Strict):
	sources: Rows | None = None


class WebsiteFormValues(Strict):
	title: Name | None = None
	fields: Rows | None = None


class DealStage(Strict):
	label: Name
	color: Annotated[str, StringConstraints(max_length=20)] | None = None


class DealStagesValues(Strict):
	stages: Annotated[list[DealStage], Field(max_length=MAX_ROWS)] | None = None


class CurrencyValues(Strict):
	currency: Annotated[Name, AfterValidator(check_currency)] | None = None


class Invite(Strict):
	email: Annotated[Name, AfterValidator(check_email)]
	role: CRMRole = "Sales User"


class TeamInvitesValues(Strict):
	invites: Annotated[list[Invite], Field(max_length=MAX_ROWS)] | None = None


class LeadOwnersValues(Strict):
	rule: Literal["Round Robin", "Load Balancing"] | None = None
	users: Rows | None = None


Values = TypeVar("Values", bound=Strict)


class Part(Strict, Generic[Values]):
	"""One part's draft: its values, the keys of `values` that are Flow's guesses, and whether
	the person edited it (a redraft leaves an edited part alone)."""

	values: Values
	guesses: Annotated[list[str], Field(max_length=10)] = []
	edited: bool = False

	@model_validator(mode="after")
	def check_guesses(self):
		given = {key for key, value in self.values if value is not None}
		if unknown := set(self.guesses) - given:
			raise ValueError(f"guesses name values the part does not have: {', '.join(sorted(unknown))}")
		return self


class Parts(Strict):
	brand: Part[BrandValues] | None = None
	lead_channels: Part[LeadChannelsValues] | None = None
	lead_sources: Part[LeadSourcesValues] | None = None
	website_form: Part[WebsiteFormValues] | None = None
	deal_stages: Part[DealStagesValues] | None = None
	currency: Part[CurrencyValues] | None = None
	team_invites: Part[TeamInvitesValues] | None = None
	lead_owners: Part[LeadOwnersValues] | None = None


class FollowUp(Strict):
	question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
	choices: Annotated[list[Name], Field(max_length=6)] = []
	answer: Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)] = ""
	skipped: bool = False

	@model_validator(mode="after")
	def check_skipped(self):
		if self.skipped and self.answer:
			raise ValueError("a skipped follow-up has no answer")
		return self


class SetupDraft(Strict):
	"""Version 1 of the draft. A part that is not drafted yet is left out, and so is a value that
	is not set. A value set to "" is kept: brand_logo "" removes the logo, as in save_brand.

	{
	  "version": 1,
	  "description": "how the person sells, in their words (at most 10,000 characters)",
	  "files": ["/private/files/price-list.pdf"],  # at most 5 File URLs added to the description
	  "follow_ups": [  # at most 3, in the order Flow asked them
	    {"question": "...", "choices": ["..."], "answer": "...", "skipped": false}
	  ],
	  "parts": {
	    "brand": {"values": {"brand_name", "brand_logo", "favicon"}, "guesses": ["brand_logo"], "edited": false},
	    "lead_channels": {"values": {"channels": ["email", "form", "import"]}, ...},
	    "lead_sources": {"values": {"sources": ["IndiaMART"]}, ...},
	    "website_form": {"values": {"title", "fields": ["Phone"]}, ...},
	    "deal_stages": {"values": {"stages": [{"label", "color"}]}, ...},  # open stages, no Won or Lost
	    "currency": {"values": {"currency": "INR"}, ...},
	    "team_invites": {"values": {"invites": [{"email", "role"}]}, ...},
	    "lead_owners": {"values": {"rule": "Round Robin", "users": ["a@example.com"]}, ...}
	  }
	}

	Lists of names hold at most 50 rows. A follow-up with no answer and not skipped is not answered yet.
	"""

	version: Literal[1] = 1
	description: Annotated[str, StringConstraints(strip_whitespace=True, max_length=10000)] = ""
	files: Annotated[list[Annotated[Url, AfterValidator(check_file)]], Field(max_length=5)] = []
	follow_ups: Annotated[list[FollowUp], Field(max_length=3)] = []
	parts: Parts = Parts()

	@classmethod
	def load(cls, for_update: bool = False) -> "SetupDraft":
		"""The stored draft, or an empty one. A stored draft that no longer fits fails loudly."""
		stored = frappe.db.get_singles_dict("FCRM Settings", for_update=for_update).setup_draft
		return cls.parse(frappe.parse_json(stored) if stored else {})

	@classmethod
	def parse(cls, value: dict) -> "SetupDraft":
		try:
			return cls.model_validate(value)
		except ValidationError as error:
			frappe.throw(
				_("The setup draft is not valid: {0}").format("; ".join(describe_errors(error))),
				title=_("Invalid setup draft"),
			)

	def merge(self, changes: dict) -> "SetupDraft":
		"""A new draft with `changes` applied: description, files and follow_ups replace the stored
		ones; each part in `parts` replaces that part, and a part set to None is removed."""
		draft = self.as_dict()
		parts = {**draft["parts"], **changes.pop("parts", {})}
		draft.update(changes, parts={name: part for name, part in parts.items() if part is not None})
		return self.parse(draft)

	def save(self) -> None:
		frappe.db.set_single_value(
			"FCRM Settings", "setup_draft", frappe.as_json(self.as_dict(), indent=None)
		)

	def as_dict(self) -> dict:
		return self.model_dump(mode="json", exclude_none=True)


def describe_errors(error: ValidationError) -> list[str]:
	messages = []
	for detail in error.errors()[:MAX_ERRORS]:
		location = ".".join(str(part) for part in detail["loc"])
		messages.append(f"{location}: {detail['msg']}" if location else detail["msg"])
	return messages


def clear_draft() -> None:
	frappe.db.set_single_value("FCRM Settings", "setup_draft", None)
