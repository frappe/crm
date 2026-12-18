import json

import frappe
from frappe.utils.password import set_encrypted_password

DOCTYPE = "Facebook Page"
FIELD = "access_token"


def execute():
	"""Encrypt existing tokens and mask old copies during migration."""
	encrypt_page_tokens()
	mask_tokens_in_versions()
	mask_tokens_in_deleted_pages()


def encrypt_page_tokens():
	"""Move plain page tokens, left in the column when the field became a Password, into __Auth."""
	frappe.only_for("System Manager")
	page_table = frappe.qb.DocType(DOCTYPE)
	for page in (
		frappe.qb.from_(page_table).select(page_table.name, page_table.access_token).run(as_dict=True)
	):
		token = page[FIELD]
		if not token or is_masked(token):
			continue

		set_encrypted_password(DOCTYPE, page.name, token, FIELD)
		frappe.db.set_value(DOCTYPE, page.name, FIELD, "*" * len(token), update_modified=False)


def mask_tokens_in_versions():
	"""Edits made before the change recorded the old and new token in each page's history."""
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
		changed = [row for row in data.get("changed") or [] if row[0] == FIELD]
		if all(is_masked(value) for row in changed for value in row[1:]):
			continue

		for row in changed:
			row[1:] = [mask(value) for value in row[1:]]
		frappe.db.set_value("Version", version.name, "data", json.dumps(data), update_modified=False)


def mask_tokens_in_deleted_pages():
	"""Pages deleted before the change kept their plain token in the Deleted Document copy."""
	frappe.only_for("System Manager")
	table = frappe.qb.DocType("Deleted Document")
	deleted = (
		frappe.qb.from_(table)
		.select(table.name, table.data)
		.where((table.deleted_doctype == DOCTYPE) & table.data.like(f'%"{FIELD}"%'))
		.run(as_dict=True)
	)
	for row in deleted:
		data = json.loads(row.data)
		if is_masked(data.get(FIELD)):
			continue

		data[FIELD] = mask(data[FIELD])
		frappe.db.set_value("Deleted Document", row.name, "data", json.dumps(data), update_modified=False)


def is_masked(value) -> bool:
	return not value or set(str(value)) == {"*"}


def mask(value):
	return "*" * len(str(value)) if value else value
