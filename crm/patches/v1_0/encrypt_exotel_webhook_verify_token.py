import frappe
from frappe.utils.password import set_encrypted_password

DOCTYPE = "CRM Exotel Settings"
FIELD = "webhook_verify_token"


def execute():
	"""Move the plain token, left in tabSingles when the field became a Password, into __Auth."""
	token = frappe.db.get_single_value(DOCTYPE, FIELD)
	if not token or set(token) == {"*"}:
		return

	set_encrypted_password(DOCTYPE, DOCTYPE, token, FIELD)
	frappe.db.set_single_value(DOCTYPE, FIELD, "*" * len(token), update_modified=False)
