from typing import TYPE_CHECKING

import frappe
from frappe import _
from frappe.utils import escape_html

from crm.page_scripts.checker import CheckerUnavailable, run_checker
from crm.page_scripts.source import is_page_script
from crm.page_scripts.summary import get_old_summary

if TYPE_CHECKING:
	from crm.page_scripts.check import ScriptCheck

DOCTYPE = "CRM Form Script"
FIELDS = ("name", "script", "enabled", "is_standard", "summary", "priority", "creation")
PRIORITY_STEP = 10


class ScriptRows:
	"""The CRM Form Script rows of one doctype and view.

	The site's script is the custom page script row that wins on the page: enabled before
	disabled, then the highest priority, then the newest. Every other row (standard, old-format,
	or another custom page script) is listed in `other_scripts`; `save` changes one only by its
	name, and `reorder` sets each row's priority.
	"""

	def __init__(self, doctype: str, view: str):
		self.doctype = doctype
		self.view = view
		self.rows = frappe.get_list(
			DOCTYPE,
			filters={"dt": doctype, "view": view},
			fields=list(FIELDS),
			order_by="creation asc, name asc",
		)

	@property
	def site_row(self) -> dict | None:
		custom = [row for row in self.rows if not row.is_standard and is_page_script(row.script)]
		return max(custom, key=lambda row: (row.enabled, row.priority or 0, row.creation)) if custom else None

	@property
	def site_script(self) -> dict | None:
		row = self.site_row
		return {"name": row.name, "script": row.script} if row else None

	def get_other_scripts(self) -> list[dict]:
		"""Each other row with its format and a one-line summary."""
		site_row = self.site_row
		return describe_rows([row for row in self.rows if row is not site_row])

	def save(
		self,
		script: str,
		check: "ScriptCheck | None",
		name: str | None = None,
		new_name: str | None = None,
		enabled: bool | None = None,
	) -> str:
		"""Write the script to the row called `name`, else to a new row called `new_name`, else to the site's row.

		The site's row and a new row are saved enabled unless `enabled` says otherwise; a named row keeps
		its state. A new row goes on top: its priority is 10 above the highest. `new_name` renames a named
		row. Returns the row's name.
		"""
		row = self.get_row(name) if name else None if new_name else self.site_row
		if new_name and new_name != (row and row.name) and frappe.db.exists(DOCTYPE, new_name):
			frappe.throw(
				_("A script called '{0}' already exists.").format(escape_html(new_name)),
				frappe.DuplicateEntryError,
			)
		doc = frappe.get_doc(DOCTYPE, row.name) if row else frappe.new_doc(DOCTYPE)
		if not row:
			# a new row wins, as the newest row does while every priority is equal
			priority = max((row.priority or 0 for row in self.rows), default=0) + PRIORITY_STEP
			row_name = new_name or self.get_new_name()
			doc.update({"name": row_name, "dt": self.doctype, "view": self.view, "priority": priority})
		if enabled is None:
			enabled = doc.enabled if name else True
		doc.update({"script": script, "enabled": int(enabled)})
		doc.flags.page_script_check = check
		doc.save()
		if row and new_name and new_name != row.name:
			return frappe.rename_doc(DOCTYPE, row.name, new_name, show_alert=False, rebuild_search=False)
		return doc.name

	@property
	def winning_rows(self) -> list[dict]:
		"""Every row, the one that wins first: the page runs rows by priority, then creation, and the last wins."""
		return sorted(
			self.rows, key=lambda row: (row.priority or 0, str(row.creation), row.name), reverse=True
		)

	def get_listed_rows(self, with_script: bool = False) -> list[dict]:
		"""Each row in winning order, with its format and a one-line summary."""
		rows = self.winning_rows
		described = describe_rows(rows)
		if with_script:
			for listed, row in zip(described, rows, strict=True):
				listed["script"] = row.script or ""
		return described

	def get_row(self, name: str) -> dict:
		"""The row called `name`; DoesNotExistError when this doctype and view have no such row."""
		row = next((row for row in self.rows if row.name == name), None)
		if not row:
			message = _("{0} {1} has no script called '{2}'.").format(
				self.doctype, self.view, escape_html(name)
			)
			frappe.throw(message, frappe.DoesNotExistError)
		return row

	def reorder(self, names: list[str]):
		"""Give the rows priorities in steps of 10 so `names[0]` wins; `names` must be every row once."""
		if sorted(names) != sorted(row.name for row in self.rows):
			frappe.throw(
				_("List every script of {0} {1} once, in the new order.").format(self.doctype, self.view)
			)
		for position, name in enumerate(reversed(names), start=1):
			priority = position * PRIORITY_STEP
			if (self.get_row(name).priority or 0) != priority:
				# a priority is not the script: standard rows take it too, without their validate
				frappe.db.set_value(DOCTYPE, name, "priority", priority)

	def get_new_name(self) -> str:
		base = f"{self.doctype} page script"
		name, number = base, 1
		while frappe.db.exists(DOCTYPE, name):
			number += 1
			name = f"{base} {number}"
		return name


def describe_rows(rows: list[dict]) -> list[dict]:
	"""Each row's name, state, priority, format and one-line summary, in the order given."""
	old = [row for row in rows if not is_page_script(row.script)]
	old_summaries = dict(zip((row.name for row in old), get_old_summaries(old), strict=True))
	return [
		{
			"name": row.name,
			"enabled": bool(row.enabled),
			"priority": row.priority or 0,
			"format": "old" if row.name in old_summaries else "page",
			"is_standard": bool(row.is_standard),
			"summary": old_summaries.get(row.name) or row.summary or "",
		}
		for row in rows
	]


def get_old_summaries(rows: list[dict]) -> list[str]:
	"""A parse-only summary of each old-format row. It never fails: a row it cannot read gets a plain line."""
	if not rows:
		return []
	try:
		outlines = run_checker({"mode": "outline", "sources": [row.script or "" for row in rows]})
	except CheckerUnavailable:
		outlines = [None] * len(rows)
	return [get_old_summary(outline) for outline in outlines]
