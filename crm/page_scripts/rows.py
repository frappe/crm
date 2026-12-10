from typing import TYPE_CHECKING

import frappe

from crm.page_scripts.checker import CheckerUnavailable, run_checker
from crm.page_scripts.source import is_page_script
from crm.page_scripts.summary import get_old_summary

if TYPE_CHECKING:
	from crm.page_scripts.check import ScriptCheck

DOCTYPE = "CRM Form Script"
FIELDS = ("name", "script", "enabled", "is_standard", "summary", "priority", "creation")


class ScriptRows:
	"""The CRM Form Script rows of one doctype and view.

	The site's script is the custom page script row that wins on the page: enabled before
	disabled, then the highest priority, then the newest. Every other row (standard, old-format, or another custom page script) is listed
	in `other_scripts`, and no method here changes it.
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
		others = [row for row in self.rows if row is not site_row]
		old = [row for row in others if not is_page_script(row.script)]
		old_summaries = dict(zip((row.name for row in old), get_old_summaries(old), strict=True))
		return [
			{
				"name": row.name,
				"format": "old" if row.name in old_summaries else "page",
				"is_standard": bool(row.is_standard),
				"enabled": bool(row.enabled),
				"summary": old_summaries.get(row.name) or row.summary or "",
			}
			for row in others
		]

	def save(self, script: str, check: "ScriptCheck") -> str:
		"""Write the script to the site's row, or to a new row; enabled either way. Returns the row's name."""
		row = self.site_row
		doc = frappe.get_doc(DOCTYPE, row.name) if row else frappe.new_doc(DOCTYPE)
		if not row:
			doc.update({"name": self.get_new_name(), "dt": self.doctype, "view": self.view})
		doc.update({"script": script, "enabled": 1})
		doc.flags.page_script_check = check
		doc.save()
		return doc.name

	def get_new_name(self) -> str:
		base = f"{self.doctype} page script"
		name, number = base, 1
		while frappe.db.exists(DOCTYPE, name):
			number += 1
			name = f"{base} {number}"
		return name


def get_old_summaries(rows: list[dict]) -> list[str]:
	"""A parse-only summary of each old-format row. It never fails: a row it cannot read gets a plain line."""
	if not rows:
		return []
	try:
		outlines = run_checker({"mode": "outline", "sources": [row.script or "" for row in rows]})
	except CheckerUnavailable:
		outlines = [None] * len(rows)
	return [get_old_summary(outline) for outline in outlines]
