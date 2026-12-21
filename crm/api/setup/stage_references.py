"""Where a choice list's row (a deal stage, a lead status, a source) is named outside its Link fields.

Kanban columns are kept in step with a rename or a removal. A name in a filter, a condition
or a script is text that a rename leaves stale, so such a row cannot be renamed or removed.
"""

import json
import re
from typing import TYPE_CHECKING

import frappe
from frappe import _

if TYPE_CHECKING:
	from crm.api.setup.choice_lists import ChoiceList

# what the user calls a view of each doctype that picks from a list
VIEW_KINDS = {"CRM Deal": "Deals view", "CRM Lead": "Leads view"}
# (doctype, what the user calls it, the field that names the doctype it is for, the text fields that may name a row);
# a view's kind comes from VIEW_KINDS
TEXT_SOURCES = (
	("CRM View Settings", "View", "dt", ("filters", "group_by_settings")),
	("CRM Service Level Agreement", "SLA", "apply_on", ("condition", "condition_json")),
	(
		"Assignment Rule",
		"Assignment rule",
		"document_type",
		(
			"assign_condition",
			"assign_condition_json",
			"unassign_condition",
			"unassign_condition_json",
			"close_condition",
		),
	),
	("CRM Form Script", "Form script", "dt", ("script",)),
	("Server Script", "Server script", "reference_doctype", ("script",)),
	("Notification", "Notification", "document_type", ("condition",)),
)


def check_unused(names: list[str], config: "ChoiceList") -> None:
	"""Refuse when a filter, condition or script on the list's records names one of `names`."""
	for name in names:
		places = get_text_references(name, config.records)
		if places:
			frappe.throw(
				_("{0} is named in {1}. Change those first, or keep it as it is.").format(
					frappe.bold(name), ", ".join(places)
				),
				title=_("In use"),
			)


def get_text_references(name: str, records: tuple[str, ...]) -> list[str]:
	"""Each place as its kind and title, such as Deals view "Open deals"."""
	pattern = get_pattern(name)
	places = []
	for doctype, kind, for_field, fields in TEXT_SOURCES:
		meta = frappe.get_meta(doctype)
		present = [field for field in fields if meta.has_field(field)]
		title = meta.get_title_field()
		rows = frappe.get_all(
			doctype, filters={for_field: ("in", records)}, fields=["name", title, for_field, *present]
		)
		for row in rows:
			if not any(pattern.search(row.get(field) or "") for field in present):
				continue
			label = _(VIEW_KINDS.get(row.get(for_field), kind) if kind == "View" else kind)
			places.append(f"{label} {frappe.bold(row.get(title) or row.name)}")
	return places


def get_pattern(name: str) -> re.Pattern:
	"""The name as a quoted string, as JSON or Python or JavaScript would write it."""
	forms = {re.escape(name), re.escape(json.dumps(name)[1:-1])}
	return re.compile(r"""(["'`])(?:%s)\1""" % "|".join(forms))


def rename_kanban_column(old: str, new: str, config: "ChoiceList") -> None:
	update_kanban_columns(
		config,
		lambda columns: [
			{**column, "name": new} if column.get("name") == old else column for column in columns
		],
	)


def drop_kanban_column(name: str, config: "ChoiceList") -> None:
	update_kanban_columns(
		config, lambda columns: [column for column in columns if column.get("name") != name]
	)


def update_kanban_columns(config: "ChoiceList", change) -> None:
	"""Boards of the list's records with a column per row: a board grouped by its field."""
	views = frappe.get_all(
		"CRM View Settings",
		filters={"dt": ("in", config.records), "column_field": config.field, "kanban_columns": ("is", "set")},
		fields=["name", "kanban_columns"],
	)
	for view in views:
		columns = frappe.parse_json(view.kanban_columns) or []
		changed = change(columns)
		if changed != columns:
			frappe.db.set_value(
				"CRM View Settings", view.name, "kanban_columns", json.dumps(changed), update_modified=False
			)
