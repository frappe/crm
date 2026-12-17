import json

import frappe

from crm.form_layout.app_layout import get_app_layout
from crm.form_layout.site_layout import PARTS


def execute():
	"""Drop each CRM Fields Layout row whose layout equals the one its app ships: the app file draws now.

	Rows that differ are the site's own changes and stay; so do rows that do not parse.
	"""
	for row in frappe.get_all("CRM Fields Layout", fields=["name", "dt", "type", "layout"]):
		try:
			layout = json.loads(row.layout or "null")
		except json.JSONDecodeError:
			continue
		if layout and layout == get_app_layout(row.dt, PARTS[row.type]):
			frappe.delete_doc("CRM Fields Layout", row.name, ignore_permissions=True)
