import json

import frappe
from frappe.utils.password import set_encrypted_password

DOCTYPE = "CRM Twilio Settings"
FIELD = "api_secret"


def execute():
	"""Keep the API key secret only in __Auth: encrypt a plain one in tabSingles, mask it in Versions."""
	encrypt_stored_secret()
	mask_secret_in_versions()


def encrypt_stored_secret():
	frappe.only_for("System Manager")
	secret = frappe.db.get_single_value(DOCTYPE, FIELD)
	if not secret or is_masked(secret):
		return

	set_encrypted_password(DOCTYPE, DOCTYPE, secret, FIELD)
	frappe.db.set_single_value(DOCTYPE, FIELD, mask(secret), update_modified=False)


def mask_secret_in_versions():
	frappe.only_for("System Manager")
	table = frappe.qb.DocType("Version")
	versions = (
		frappe.qb.from_(table)
		.select(table.name, table.data)
		.where((table.ref_doctype == DOCTYPE) & table.data.like(f'%"{FIELD}"%'))
		.run(as_dict=True)
	)
	for version in versions:
		data = json.loads(version.data)
		changed = [masked_change(change) for change in data.get("changed", [])]
		if changed != data.get("changed", []):
			data["changed"] = changed
			frappe.db.set_value("Version", version.name, "data", frappe.as_json(data), update_modified=False)


def masked_change(change: list) -> list:
	fieldname, old, new = change
	if fieldname != FIELD:
		return change
	return [fieldname, mask(old), mask(new)]


def mask(value):
	if not value or not isinstance(value, str) or is_masked(value):
		return value
	return "*" * len(value)


def is_masked(value: str) -> bool:
	return set(value) == {"*"}
