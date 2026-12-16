import frappe

from crm.api.settings.web_forms import ALLOWED_DOCTYPES, FORM_MODULE, guest_can_select


def execute():
	"""Published forms accept Link fields only for doctypes guests may select; drop the others.

	The forms stay published with their other fields.
	"""
	forms = frappe.get_all(
		"Web Form",
		filters={"module": FORM_MODULE, "doc_type": ["in", ALLOWED_DOCTYPES], "crm_published": 1},
		pluck="name",
	)
	for form in forms:
		links = frappe.get_all(
			"Web Form Field",
			filters={"parent": form, "parenttype": "Web Form", "fieldtype": "Link"},
			fields=["name", "fieldname", "options"],
		)
		for link in links:
			if guest_can_select(link.options):
				continue
			frappe.db.delete("Web Form Field", link.name)
			print(f"Web Form {form}: removed Link field {link.fieldname} ({link.options})")
		frappe.clear_document_cache("Web Form", form)
