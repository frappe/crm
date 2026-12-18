# Copyright (c) 2023, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.realtime import get_site_room
from frappe.utils import escape_html

from crm.page_scripts.check import ScriptCheck
from crm.page_scripts.source import is_page_script

# install, migrate, patches and fixture sync write these rows; a missing checker must never stop them.
# A Data Import sets only in_import, so it is checked like a form save.
SYSTEM_WRITE_FLAGS = ("in_install", "in_migrate", "in_patch", "in_fixtures")


class CRMFormScript(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		dt: DF.Link
		enabled: DF.Check
		is_standard: DF.Check
		priority: DF.Int
		script: DF.Code | None
		summary: DF.SmallText | None
		view: DF.Literal["Form", "List", "Kanban"]
	# end: auto-generated types

	def validate(self):
		in_user_env = not (
			frappe.flags.in_install
			or frappe.flags.in_patch
			or frappe.flags.in_test
			or frappe.flags.in_fixtures
		)
		if in_user_env and not self.is_new() and self.is_standard and not frappe.conf.developer_mode:
			# only enabled can be changed for standard form scripts
			if self.has_value_changed("enabled"):
				enabled_value = self.enabled
				self.reload()
				self.enabled = enabled_value
			else:
				frappe.throw(_("You need to be in developer mode to edit a Standard Form Script"))
		self.check_page_script()

	def check_page_script(self):
		"""Run the checker on a new or changed page script; an old-format script never reaches it."""
		is_changed = self.is_new() or any(self.has_value_changed(f) for f in ("script", "dt", "view"))
		is_system_write = any(frappe.flags.get(flag) for flag in SYSTEM_WRITE_FLAGS)
		if not is_page_script(self.script):
			self.summary = None
			if self.view == "Kanban" and is_changed and not is_system_write:
				frappe.throw(_("A Kanban script must be a page script: export default { ... }"))
			return
		if not is_changed:
			return
		if is_system_write:
			# the summary would describe the old script
			self.summary = None
			return
		check = self.flags.page_script_check or ScriptCheck(self.dt, self.view, self.script).run()
		if check.has_errors:
			messages = "<br>".join(escape_html(message) for message in check.error_messages)
			frappe.throw(messages, title=_("This page script has problems"))
		self.summary = check.summary

	def on_update(self):
		self.publish_change()

	def on_trash(self):
		self.publish_change()

	def publish_change(self):
		"""Tell open tabs that this doctype's page scripts changed, so their pages load them again."""
		frappe.publish_realtime(
			"crm_form_script_updated",
			{"dt": self.dt, "view": self.view},
			room=get_site_room(),
			after_commit=True,
		)


def get_form_script(dt, view="Form"):
	"""Returns the form script for the given doctype"""
	FormScript = frappe.qb.DocType("CRM Form Script")
	query = (
		frappe.qb.from_(FormScript)
		.select("script")
		.where(FormScript.dt == dt)
		.where(FormScript.view == view)
		.where(FormScript.enabled == 1)
		.orderby(FormScript.priority)
		.orderby(FormScript.creation)
	)

	doc = query.run(as_dict=True)
	if doc:
		return [d.script for d in doc] if len(doc) > 1 else doc[0].script
	else:
		return None
