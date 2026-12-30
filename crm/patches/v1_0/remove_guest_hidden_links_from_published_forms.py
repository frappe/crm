import frappe
from frappe import _

<<<<<<< HEAD
from crm.api.form import ALLOWED_DOCTYPES, FORM_MODULE, guest_can_select
=======
from crm.api.settings.web_forms import ALLOWED_DOCTYPES, FORM_MODULE, guest_can_select
from crm.install import add_web_form_custom_fields
>>>>>>> 9333bb0 (fix: add web form fields before the patch that reads them)


def execute():
	"""Published forms accept Link fields only for doctypes guests may select; drop the others.

	The forms stay published with their other fields, unless a dropped field was required.
	"""
	# after_migrate adds these fields too, but only once every patch has run
	add_web_form_custom_fields()
	forms = frappe.get_all(
		"Web Form",
		filters={"module": FORM_MODULE, "doc_type": ["in", ALLOWED_DOCTYPES]},
		or_filters={"crm_published": 1, "published": 1},
		fields=["name", "doc_type"],
	)
	for form in forms:
		removed = remove_hidden_links(form.name)
		required = [link.fieldname for link in removed if is_required(form.doc_type, link)]
		if required:
			unpublish(form.name, required)
		frappe.clear_document_cache("Web Form", form.name)


def remove_hidden_links(form: str) -> list:
	links = frappe.get_all(
		"Web Form Field",
		filters={"parent": form, "parenttype": "Web Form", "fieldtype": "Link"},
		fields=["name", "fieldname", "options", "reqd"],
	)
	removed = [link for link in links if not guest_can_select(link.options)]
	for link in removed:
		frappe.db.delete("Web Form Field", link.name)
		print(f"Web Form {form}: removed Link field {link.fieldname} ({link.options})")
	return removed


def is_required(doctype: str, link) -> bool:
	field = frappe.get_meta(doctype).get_field(link.fieldname)
	return bool(link.reqd or (field and field.reqd))


def unpublish(form: str, fieldnames: list[str]):
	"""Without a required field every submission fails, so take the form offline."""
	frappe.db.set_value("Web Form", form, {"crm_published": 0, "published": 0})
	fields = ", ".join(fieldnames)
	print(f"Web Form {form}: unpublished, it needs the removed field(s) {fields}")
	frappe.log_error(
		title=_("Web Form {0} unpublished").format(form),
		message=_(
			"The required Link field(s) {0} were removed because guests can't select their records. "
			"Add the fields back after you give guests access to those records, or make them optional, "
			"then publish the form again."
		).format(fields),
	)
