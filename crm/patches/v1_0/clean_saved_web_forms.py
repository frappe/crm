import frappe
from frappe.utils import escape_html

from crm.api.settings.web_forms import (
	ALLOWED_DOCTYPES,
	CONDITION_KEYS,
	FIELD_TEXT_KEYS,
	FORM_MODULE,
	FORM_TEXT_KEYS,
	clean_text,
)
from crm.utils.form_conditions import is_plain_condition


def execute():
	"""Bring saved forms in line with what saving a form now allows; a comment on the form keeps the old text."""
	forms = {"module": FORM_MODULE, "doc_type": ("in", ALLOWED_DOCTYPES)}
	for name in frappe.get_all("Web Form", forms, pluck="name"):
		clean_form(frappe.get_doc("Web Form", name))


def clean_form(form):
	changes = [(form, key, clean_text(form.get(key))) for key in FORM_TEXT_KEYS]
	for field in form.web_form_fields:
		changes += [(field, key, clean_text(field.get(key))) for key in FIELD_TEXT_KEYS]
		changes += [(field, key, "") for key in CONDITION_KEYS if not is_plain_condition(field.get(key))]
	changes = [(row, key, value) for row, key, value in changes if value != row.get(key)]
	if not changes:
		return

	for row, key, value in changes:
		frappe.db.set_value(row.doctype, row.name, key, value, update_modified=False)
	old_text = "".join(
		f"<li>{row.get('fieldname') or 'form'}, {key}: <code>{escape_html(row.get(key))}</code></li>"
		for row, key, _value in changes
	)
	form.add_comment("Comment", f"CRM removed unsupported text:<ul>{old_text}</ul>")
	frappe.clear_document_cache("Web Form", form.name)
