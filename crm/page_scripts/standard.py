import os

import frappe

from crm.page_scripts.check import ScriptCheck

DOCTYPE = "CRM Form Script"
FOLDER = os.path.join(os.path.dirname(__file__), "standard_rows")


class StandardRow:
	"""A Form page script row CRM ships, whose text is `standard_rows/<file>.js`.

	`sync` is the row's one writer. The checker never gates it, so install, migrate and a
	user's save of ERPNext CRM Settings work on a server without node.
	"""

	def __init__(self, name: str, doctype: str, file: str):
		self.name = name
		self.doctype = doctype
		self.file = file

	@property
	def script(self) -> str:
		# `file` is one of CRM's own names, never user input
		path = os.path.join(FOLDER, self.file)
		with open(path, encoding="utf-8") as script_file:  # nosemgrep: frappe-security-file-traversal
			return script_file.read()

	def sync(self, create: bool = True):
		"""Write the shipped text to the standard row, or create the row when `create` is set.

		A row with this name that is not standard is the site's own and stays as it is. An update
		keeps `enabled`.
		"""
		row = frappe.db.get_value(DOCTYPE, self.name, ["is_standard", "script"], as_dict=True)
		script = self.script
		if row and (not row.is_standard or row.script == script):
			return
		if not row and not create:
			return
		values = {"script": script, "summary": self.get_summary(script)}
		if row:
			frappe.db.set_value(DOCTYPE, self.name, values)
			return
		doc = frappe.get_doc(
			{"doctype": DOCTYPE, "name": self.name, "dt": self.doctype, "view": "Form", "enabled": 1}
		)
		doc.update({**values, "is_standard": 1})
		# the form's validate would run the checker as a gate
		doc.flags.ignore_validate = True
		doc.insert()

	def get_summary(self, script: str) -> str | None:
		"""The checker's one-line summary, or None when the checker is unavailable or finds a problem."""
		check = ScriptCheck(self.doctype, "Form", script).run()
		return None if check.has_errors else check.summary or None
