"""The choice lists setup edits: deal stages, lead statuses, lead sources and lost reasons."""

from dataclasses import dataclass
from typing import Literal

import frappe
from frappe import _
from frappe.query_builder.functions import Count

from crm.api.settings.web_forms import FORM_SOURCE
from crm.api.setup.choice_list_update import ChoiceListUpdate

MAX_ROWS = 50
ListKey = Literal["lead_statuses", "lead_sources", "lost_reasons"]


@dataclass(frozen=True)
class ChoiceList:
	"""A list of records that other records pick by name, such as CRM Lead Source.

	`records` pick a row through `field`. An `ordered` list has a position, a type and a colour:
	a removed row moves its records to the nearest kept row before it, and rows of `closed_types`
	end the list, outside the edited rows. In a list with no order, a row still in use cannot be
	removed. `fixed` rows are needed by code by name: never renamed or removed.
	"""

	key: str
	doctype: str
	name_field: str
	noun: str
	records: tuple[str, ...]
	field: str
	ordered: bool = False
	closed_types: tuple[str, ...] = ()
	colors: tuple[str, ...] = ()
	fixed: tuple[str, ...] = ()
	max_rows: int = MAX_ROWS

	def get_fixed_reason(self, name: str) -> str:
		return get_fixed_reasons()[name]


DEAL_STAGES = ChoiceList(
	key="deal_stages",
	doctype="CRM Deal Status",
	name_field="deal_status",
	noun="deal stage",
	records=("CRM Deal",),
	field="status",
	ordered=True,
	closed_types=("Won", "Lost"),
	# new stages take the first color no open stage has; Won and Lost keep green and red
	colors=("gray", "orange", "blue", "yellow", "purple", "cyan", "teal", "violet", "pink", "amber"),
)

LISTS = (
	ChoiceList(
		key="lead_statuses",
		doctype="CRM Lead Status",
		name_field="lead_status",
		noun="lead status",
		records=("CRM Lead",),
		field="status",
		ordered=True,
		# convert sets Qualified by name, and a Lost-type status blocks convert
		closed_types=("Won", "Lost"),
		# the end statuses keep green, teal, red and purple
		colors=("gray", "orange", "blue", "yellow", "cyan", "violet", "pink", "amber"),
	),
	ChoiceList(
		key="lead_sources",
		doctype="CRM Lead Source",
		name_field="source_name",
		noun="lead source",
		records=("CRM Lead", "CRM Deal"),
		field="source",
		fixed=("Email", FORM_SOURCE, "WhatsApp"),
	),
	ChoiceList(
		key="lost_reasons",
		doctype="CRM Lost Reason",
		name_field="lost_reason",
		noun="lost reason",
		records=("CRM Lead", "CRM Deal"),
		field="lost_reason",
		fixed=("Other",),
	),
)


@frappe.whitelist(methods=["POST"])
def save_choice_list(choice_list: ListKey, rows: list[dict]) -> dict:
	"""Save one choice list's rows: lead statuses, lead sources or lost reasons.

	Returns rows (as in get_setup_status) and moved ([{name, to, records}]: the leads of each removed
	lead status and the status they moved to, in one bulk update with no lead hooks). Lead statuses:
	rows are the open ones in order, the first becomes Open; Won and Lost statuses are not in rows
	and stay. Sources and reasons: a row still used by leads or deals cannot be removed (rename it).
	A fixed row (locked in get_setup_status) is kept as it is. A row named in a filter, condition or
	script cannot be renamed or removed. Needs System Manager.
	choice_list: lead_statuses, lead_sources or lost_reasons.
	rows: at most 50, as {name, label}; name is the record it keeps (renamed to label), left out for a new row.
	"""
	frappe.only_for("System Manager")
	config = get_choice_list(choice_list)
	moved = ChoiceListUpdate(config, rows).apply()
	return {"rows": get_rows(config), "moved": moved}


def get_choice_lists() -> dict:
	"""Every list setup edits, by key: lead_statuses, lead_sources, lost_reasons."""
	return {config.key: get_rows(config) for config in LISTS}


def get_fixed_reasons() -> dict[str, str]:
	"""Why each fixed row stays: code sets or reads it by name."""
	return {
		"Email": _("Email intake sets it, so it stays"),
		FORM_SOURCE: _("Web forms set it, so it stays"),
		"WhatsApp": _("WhatsApp sets it, so it stays"),
		"Other": _("Asks for a note when picked, so it stays"),
	}


def get_choice_list(key: str) -> ChoiceList:
	return next(config for config in LISTS if config.key == key)


def get_rows(config: ChoiceList) -> list[dict]:
	"""Each row: name, records (leads and deals that pick it), locked (why it cannot be removed,
	or null), fixed (it cannot be renamed either); type and color too in an ordered list."""
	Row = frappe.qb.DocType(config.doctype)
	query = frappe.qb.from_(Row).select(Row.name).limit(2 * MAX_ROWS)
	if config.ordered:
		query = query.select(Row.type, Row.color).orderby(Row.position)
	else:
		query = query.orderby(Row.creation)
	counts = get_record_counts(config)
	return [{**row, **get_usage(config, row.name, counts)} for row in query.run(as_dict=True)]


def get_record_counts(config: ChoiceList) -> dict[str, dict[str, int]]:
	"""{doctype: {row name: records}} for each doctype that picks from the list."""
	counts = {}
	for doctype in config.records:
		Record = frappe.qb.DocType(doctype)
		column = Record[config.field]
		rows = frappe.qb.from_(Record).select(column, Count("*")).where(column.isnotnull()).groupby(column)
		counts[doctype] = dict(rows.run())
	return counts


def get_usage(config: ChoiceList, name: str, counts: dict) -> dict:
	used = {doctype: counts[doctype].get(name, 0) for doctype in config.records}
	usage = {"records": sum(used.values()), "locked": None, "fixed": name in config.fixed}
	if name in config.fixed:
		usage["locked"] = config.get_fixed_reason(name)
	elif not config.ordered and usage["records"]:
		usage["locked"] = get_used_by_line(used)
	return usage


def get_used_by_line(used: dict[str, int]) -> str:
	"""Such as "Used by 12 leads and 1 deal, rename it instead"."""
	parts = [count_records(doctype, count) for doctype, count in used.items() if count]
	records = parts[0] if len(parts) == 1 else _("{0} and {1}").format(*parts)
	return _("Used by {0}, rename it instead").format(records)


def count_records(doctype: str, count: int) -> str:
	if doctype == "CRM Lead":
		return _("1 lead") if count == 1 else _("{0} leads").format(count)
	return _("1 deal") if count == 1 else _("{0} deals").format(count)
