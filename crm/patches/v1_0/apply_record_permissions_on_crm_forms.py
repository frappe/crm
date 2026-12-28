import frappe


def execute():
	"""A form saved before this let whoever created a lead or deal read all of it through the form."""
	filters = {"module": "FCRM", "doc_type": ("in", ("CRM Lead", "CRM Deal")), "is_standard": 0}
	frappe.db.set_value("Web Form", filters, "apply_document_permissions", 1, update_modified=False)
