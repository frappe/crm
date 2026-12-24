import frappe
from frappe.utils import cint


def add_rows_for_primary_fields(doc, method=None):
	"""Contact before_validate: add the email and phone rows for `email_id`, `phone` and `mobile_no`.

	Contact takes these fields from its `email_ids` and `phone_nos` tables and clears them when
	the tables are empty, so a value set directly on them, as an import does, would be lost.
	Only for a new contact or an import, so removing the last row of a saved contact still clears it.
	"""
	if not (doc.is_new() or frappe.flags.in_import):
		return

	if doc.email_id and not doc.email_ids:
		doc.append("email_ids", {"email_id": doc.email_id, "is_primary": 1})

	if not doc.phone_nos:
		if doc.phone:
			doc.append(
				"phone_nos",
				{
					"phone": doc.phone,
					"is_primary_phone": 1,
					"is_primary_mobile_no": cint(doc.phone == doc.mobile_no),
				},
			)
		if doc.mobile_no and doc.mobile_no != doc.phone:
			doc.append("phone_nos", {"phone": doc.mobile_no, "is_primary_mobile_no": 1})
