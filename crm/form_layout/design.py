"""A part's layout in Design mode: the layout an app ships (layouts.json), read and written as the app's code.

A custom doctype has no app, so its layouts stay this site's own rows in Design too.
"""

import json
import os

import frappe
from frappe import _
from frappe.modules.utils import get_doc_path

from crm.form_layout.app_layout import get_layout_app, write_app_layout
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

	def write(self, layout: str) -> str:
		return write_app_layout(self.doctype, self.part, json.loads(layout))

	def reset(self):
		frappe.throw(_("Design mode has no reset: the app's file is the layout."), frappe.ValidationError)


def get_layout_store(doctype: str, part: str, mode: str = "Customize") -> FormLayoutStore:
	if mode == "Design" and not frappe.get_meta(doctype).custom:
		return AppLayoutStore(doctype, part)
	return FormLayoutStore(doctype, part)


def check_no_site_custom_fields(doctype: str, sections: list[dict]):
	"""An app's layout cannot place a field only this site has: other sites would not have it."""
	placed = {
		fieldname
		for section in sections
		for column in section.get("columns") or []
		for fieldname in column["fields"]
	}
	if site_fields := sorted(placed & set(get_site_custom_fieldnames(doctype))):
		frappe.throw(
			_("{0} is a site custom field, so an app layout cannot place it.").format(", ".join(site_fields)),
			frappe.ValidationError,
		)


def get_site_custom_fieldnames(doctype: str) -> list[str]:
	return frappe.get_all("Custom Field", filters={"dt": doctype}, pluck="fieldname")


def get_shipped(doctype: str, part: str) -> str | None:
	"""The title of the app whose layouts.json ships a doctype's part, None when no app ships it."""
	app = get_layout_app(doctype, part)
	if not app:
		return None
	titles = frappe.get_hooks("app_title", app_name=app)
	return titles[0] if titles else app


def get_doctype_file(doctype: str) -> str | None:
	"""The JSON file a standard DocType's save writes in developer mode, from its app's repository (such
	as crm/fcrm/doctype/crm_deal/crm_deal.json); None for a custom doctype, which has no file."""
	meta = frappe.get_meta(doctype)
	if meta.custom or not frappe.conf.developer_mode:
		return None
	folder = get_doc_path(meta.module, "DocType", doctype)
	app = frappe.db.get_value("Module Def", meta.module, "app_name")
	path = os.path.join(folder, f"{frappe.scrub(doctype)}.json")
	return os.path.relpath(path, os.path.dirname(frappe.get_app_path(app)))
