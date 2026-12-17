import frappe
from frappe import _

from crm.api import settings
from crm.api.deprecation import moved_to
from crm.api.settings import ui as settings_ui
from crm.api.settings import web_forms
from crm.api.settings.web_forms import (  # released import paths
	ALLOWED_DOCTYPES,
	FORM_MODULE,
	FORM_SOURCE,
	booking_page_forms,
	enrich_form_submission,
	ensure_form_source,
	guest_can_select,
)


@frappe.whitelist(methods=["POST"])
def test_submit_form(name: str, values: dict) -> dict:
	"""Dry-run a submission of a draft form: check required fields, create nothing.

	The web form page calls it from the builder's preview. Needs a manager.
	name: the Web Form.
	values: the answers, keyed by fieldname.
	"""
	web_forms.check_manager()
	doc = web_forms.get_crm_form(name)
	for f in doc.web_form_fields:
		if f.fieldtype in web_forms.LAYOUT_BREAKS:
			continue
		value = values.get(f.fieldname)
		if f.reqd and (value is None or value == ""):
			frappe.throw(_("{0} is required").format(f.label or f.fieldname))
	return {"test": True}


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(settings_ui.get_form_fields)
def get_form_fields(document_type: str) -> list[dict]:
	return settings_ui.get_form_fields(document_type)


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(settings_ui.get_hidden_seed)
def get_hidden_seed(document_type: str) -> list[dict]:
	return settings_ui.get_hidden_seed(document_type)


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(settings_ui.link_field_guest_access)
def link_field_guest_access(doctype: str) -> dict:
	return settings_ui.link_field_guest_access(doctype)


@frappe.whitelist(methods=["POST"])
@moved_to(settings_ui.grant_guest_link_access)
def grant_guest_link_access(doctype: str) -> dict:
	return settings_ui.grant_guest_link_access(doctype)


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(settings.list_forms)
def list_forms() -> list[dict]:
	return settings.list_forms()


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(settings.get_form_config)
def get_form_config(name: str) -> dict:
	return settings.get_form_config(name)


@frappe.whitelist(methods=["POST"])
@moved_to(settings.save_form)
def save_form(name: str | None, form: dict | str) -> dict:
	return settings.save_form(name, frappe.parse_json(form or "{}"))


@frappe.whitelist(methods=["POST"])
@moved_to(settings.set_published)
def set_published(name: str, published: int) -> None:
	settings.set_published(name, bool(int(published)))


@frappe.whitelist(methods=["POST"])
@moved_to(settings.delete_form)
def delete_form(name: str) -> None:
	settings.delete_form(name)
