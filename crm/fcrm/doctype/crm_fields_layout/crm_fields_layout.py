# Copyright (c) 2024, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import json

import frappe
from frappe import _
from frappe.model.document import Document

from crm.api.deprecation import moved_to
from crm.api.record import ui
from crm.utils.form_conditions import is_readable

CONDITION_KEYS = ("depends_on", "mandatory_depends_on", "read_only_depends_on", "collapsible_depends_on")


class CRMFieldsLayout(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		dt: DF.Link | None
		layout: DF.Code | None
		type: DF.Literal["Quick Entry", "Side Panel", "Data Fields", "Grid Row", "Required Fields"]
	# end: auto-generated types

	def validate(self):
		self.check_script_conditions()

	def check_script_conditions(self):
		"""A Sales Manager or System Manager saves any condition. Another role a site lets
		write layouts saves only conditions the record page parses. Conditions the layout
		already has stay."""
		if set(frappe.get_roles()) & {"System Manager", "Sales Manager"}:
			return
		before = self.get_doc_before_save()
		kept = set(get_conditions(before and before.layout))
		for condition in get_conditions(self.layout):
			if condition not in kept and not is_readable(condition):
				frappe.throw(
					_(
						"Only a Sales Manager or System Manager can save this condition: {0}. Compare fields with ==, !=, <, >, && and ||, or pick values in the condition editor."
					).format(condition),
					frappe.PermissionError,
				)


def get_conditions(layout: str | None) -> list[str]:
	"""Every condition in a layout's JSON text: a section's, or a field's in an older layout."""
	found = []

	def walk(node):
		if isinstance(node, list):
			for item in node:
				walk(item)
		elif isinstance(node, dict):
			for key, value in node.items():
				if key in CONDITION_KEYS and isinstance(value, str) and value.strip():
					found.append(value.strip())
				else:
					walk(value)

	walk(json.loads(layout) if layout else [])
	return found


# released frontends read these layouts with POST
@frappe.whitelist(methods=["GET", "POST"])
@moved_to(ui.get_fields_layout)
def get_fields_layout(doctype: str, type: str, parent_doctype: str | None = None):
	return ui.get_fields_layout(doctype, type, parent_doctype)


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(ui.get_sidepanel_sections)
def get_sidepanel_sections(doctype: str):
	return ui.get_sidepanel_sections(doctype)


@frappe.whitelist(methods=["POST"])
@moved_to(ui.save_fields_layout)
def save_fields_layout(doctype: str, type: str, layout: str):
	return json.dumps(ui.save_fields_layout(doctype, type, frappe.parse_json(layout)))
