"""Where a deal status is named outside the Link on CRM Deal.

Kanban columns are kept in step with a rename or a removal. A name in a filter, a condition
or a script is text that a rename leaves stale, so such a status cannot be renamed or removed.
"""

import json
import re

import frappe
from frappe import _

DEAL = "CRM Deal"
# (doctype, what the user calls it, the field that names the doctype it is for, the text fields that may name a status)
TEXT_SOURCES = (
	("CRM View Settings", "Deals view", "dt", ("filters", "group_by_settings")),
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


def check_unused(statuses: list[str]) -> None:
	"""Refuse when a filter, condition or script names one of `statuses`."""
	for status in statuses:
		places = get_text_references(status)
		if places:
			frappe.throw(
				_("{0} is named in {1}. Change those first, or keep this stage as it is.").format(
					frappe.bold(status), ", ".join(places)
				),
				title=_("Deal stage in use"),
			)


def get_text_references(status: str) -> list[str]:
	"""Each place as its kind and title, such as Deals view "Open deals"."""
	pattern = get_pattern(status)
	places = []
	for doctype, kind, for_field, fields in TEXT_SOURCES:
		meta = frappe.get_meta(doctype)
		present = [field for field in fields if meta.has_field(field)]
		title = meta.get_title_field()
		rows = frappe.get_all(doctype, filters={for_field: DEAL}, fields=["name", title, *present])
		places += [
			f"{_(kind)} {frappe.bold(row.get(title) or row.name)}"
			for row in rows
			if any(pattern.search(row.get(field) or "") for field in present)
		]
	return places


def get_pattern(status: str) -> re.Pattern:
	"""The status as a quoted string, as JSON or Python or JavaScript would write it."""
	forms = {re.escape(status), re.escape(json.dumps(status)[1:-1])}
	return re.compile(r"""(["'`])(?:%s)\1""" % "|".join(forms))


def rename_kanban_column(old: str, new: str) -> None:
	update_kanban_columns(
		lambda columns: [
			{**column, "name": new} if column.get("name") == old else column for column in columns
		]
	)


def drop_kanban_column(status: str) -> None:
	update_kanban_columns(lambda columns: [column for column in columns if column.get("name") != status])


def update_kanban_columns(change) -> None:
	views = frappe.get_all(
		"CRM View Settings",
		filters={"dt": DEAL, "column_field": "status", "kanban_columns": ("is", "set")},
		fields=["name", "kanban_columns"],
	)
	for view in views:
		columns = frappe.parse_json(view.kanban_columns) or []
		changed = change(columns)
		if changed != columns:
			frappe.db.set_value(
				"CRM View Settings", view.name, "kanban_columns", json.dumps(changed), update_modified=False
			)
