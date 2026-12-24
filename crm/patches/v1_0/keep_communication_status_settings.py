import frappe

FIELDS = ("auto_mark_replied_on_response", "auto_reopen_on_new_communication")


def execute():
	"""New sites turn these on; an existing site keeps what it has, so store it explicitly."""
	for field in FIELDS:
		frappe.db.set_single_value("FCRM Settings", field, frappe.db.get_single_value("FCRM Settings", field))
