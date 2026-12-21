# Copyright (c) 2024, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import json

import frappe
from frappe.model.document import Document

from crm.api.deprecation import moved_to
from crm.api.record import ui
from crm.form_layout.app_layout import check_part
from crm.form_layout.site_layout import PARTS


class CRMFieldsLayout(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		dt: DF.Link | None
		layout: DF.Code | None
		type: DF.Literal[
			"Quick Entry", "Side Panel", "Data Fields", "Grid Row", "Required Fields", "Inbox Panel"
		]
	# end: auto-generated types

	def validate(self):
		check_part(self.dt, PARTS[self.type])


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
