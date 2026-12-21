"""The deal stages: the open CRM Deal Statuses in order, before the closed ones (Won, Lost)."""

import frappe
from frappe import _
from frappe.query_builder.functions import Count

from crm.api.setup.choice_list_update import ChoiceListUpdate
from crm.api.setup.choice_lists import DEAL_STAGES

MAX_STAGES = DEAL_STAGES.max_rows
CLOSED_TYPES = DEAL_STAGES.closed_types


def get_deal_stages() -> list[dict]:
	"""Every deal status in order, with how many deals it holds."""
	Status = frappe.qb.DocType("CRM Deal Status")
	Deal = frappe.qb.DocType("CRM Deal")
	deals = (
		frappe.qb.from_(Deal)
		.select(Deal.status, Count("*").as_("deals"))
		.groupby(Deal.status)
		.run(as_dict=True)
	)
	counts = {row.status: row.deals for row in deals}
	statuses = (
		frappe.qb.from_(Status)
		.select(Status.name, Status.type, Status.color)
		.orderby(Status.position)
		.limit(MAX_STAGES + len(CLOSED_TYPES))
		.run(as_dict=True)
	)
	return [{**status, "deals": counts.get(status.name, 0)} for status in statuses]


def get_currency() -> str | None:
	return frappe.db.get_single_value("FCRM Settings", "currency") or None


class DealStagesUpdate(ChoiceListUpdate):
	"""Make the open deal statuses match `stages`, in order, as ChoiceListUpdate does.

	Stages that had a probability keep it; a new one sits evenly between its neighbours. Each move
	is {status, to, deals}. Won and Lost stay as they are, after the open stages.
	"""

	extra_fields = ("probability",)

	def __init__(self, stages: list[dict]):
		super().__init__(DEAL_STAGES, stages)

	def get_move(self, name: str, to: str, count: int) -> dict:
		return {"status": name, "to": to, "deals": count}

	def get_order_values(self, saved: list[dict | None]) -> list[dict]:
		probabilities = get_probabilities([row.probability if row else None for row in saved])
		return [{"probability": probability} for probability in probabilities]


def get_probabilities(known: list[float | None]) -> list[float]:
	"""Stages that had a probability keep it; a new one sits evenly between its neighbours."""
	result = list(known)
	index = 0
	while index < len(result):
		if result[index] is not None:
			index += 1
			continue
		end = index
		while end < len(result) and result[end] is None:
			end += 1
		low = result[index - 1] if index else 0
		high = result[end] if end < len(result) else 100
		for step, at in enumerate(range(index, end), start=1):
			result[at] = round(low + (high - low) * step / (end - index + 1))
		index = end
	return result


def set_currency(currency: str) -> None:
	"""The currency is set once: deals keep their amounts in it."""
	saved = get_currency()
	if saved == currency:
		return
	if saved:
		frappe.throw(_("The currency is already {0} and cannot be changed").format(frappe.bold(saved)))
	if not frappe.db.exists("Currency", currency):
		frappe.throw(_("Currency {0} not found").format(frappe.bold(currency)))
	frappe.db.set_single_value("FCRM Settings", "currency", currency)
