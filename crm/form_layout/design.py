"""A part's layout in Design mode: the layout an app ships (layouts.json), read and written as the app's code.

A custom doctype has no app, so its layouts stay this site's own rows in Design too.
"""

import json

import frappe
from frappe import _

from crm.form_layout.app_layout import write_app_layout
from crm.form_layout.site_layout import get_site_layout
from crm.form_layout.store import FormLayoutStore, without_field


class AppLayoutStore(FormLayoutStore):
	"""A standard doctype's part as its app ships it; this site's own row is not read or written."""

	@property
	def saved(self) -> list | None:
		return self.shipped

	@property
	def default(self) -> list:
		"""The page's fallback without this site's custom fields: the app's layout cannot place them."""
		layout = super().default
		for fieldname in get_site_custom_fieldnames(self.doctype):
			without_field(layout, fieldname)
		return layout

	@property
	def has_site_layout(self) -> bool:
		"""This site keeps its own row of the part, so its records do not show the app's layout."""
		return get_site_layout(self.doctype, self.part) is not None

	def write(self, layout: str):
		write_app_layout(self.doctype, self.part, json.loads(layout))

	def reset(self):
		frappe.throw(_("Design mode has no reset: the app's file is the layout."), frappe.ValidationError)


def get_layout_store(doctype: str, part: str, mode: str = "Customize") -> FormLayoutStore:
	if mode == "Design" and not frappe.get_meta(doctype).custom:
		return AppLayoutStore(doctype, part)
	return FormLayoutStore(doctype, part)


def check_no_site_custom_fields(doctype: str, sections: list[dict]):
	"""An app's layout cannot place a field only this site has: other sites would not have it."""
	placed = {
		fieldname for section in sections for column in section["columns"] for fieldname in column["fields"]
	}
	if site_fields := sorted(placed & set(get_site_custom_fieldnames(doctype))):
		frappe.throw(
			_("{0} is a site custom field, so an app layout cannot place it.").format(", ".join(site_fields)),
			frappe.ValidationError,
		)


def get_site_custom_fieldnames(doctype: str) -> list[str]:
	return frappe.get_all("Custom Field", filters={"dt": doctype}, pluck="fieldname")
