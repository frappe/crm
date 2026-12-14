import frappe
from frappe import _

from crm.api.discovery import ui_only


@frappe.whitelist(methods=["GET"])
@ui_only
@frappe.read_only()
def get_deal_contacts(name: str) -> list[dict]:
	"""Return a deal's contacts for its side panel, primary first.

	Each has name, image, full_name, designation, email, mobile_no, is_primary, can_write (the
	user can edit the contact), and every email (email_ids) and phone (phone_nos).
	name: the CRM Deal's name.
	"""
	if not frappe.has_permission("CRM Deal", "read", name):
		frappe.throw(_("Not permitted"), frappe.PermissionError)

	rows = frappe.get_all(
		"CRM Contacts",
		filters={"parenttype": "CRM Deal", "parent": name},
		fields=["contact", "is_primary"],
		order_by="is_primary desc, idx asc",
		distinct=True,
	)
	return [get_deal_contact(row.contact, row.is_primary) for row in rows if row.contact]


def get_deal_contact(name: str, is_primary: int) -> dict:
	contact = frappe.get_doc("Contact", name)
	return {
		"name": contact.name,
		"image": contact.image,
		"full_name": contact.full_name,
		"designation": contact.designation,
		"email": contact.email_id,
		"mobile_no": contact.mobile_no,
		"is_primary": is_primary,
		# every email and phone, so the side panel can edit them in place
		"email_ids": [{"name": row.name, "email_id": row.email_id} for row in contact.email_ids],
		"phone_nos": [{"name": row.name, "phone": row.phone} for row in contact.phone_nos],
		"can_write": frappe.has_permission("Contact", "write", name),
	}
