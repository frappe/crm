from collections import Counter

import frappe
from frappe.desk.form.activity import EMAIL_PAGE_SIZE
from frappe.desk.form.load import get_communication_data
from frappe.model.base_document import get_controller


def get_timeline_config(doctype: str) -> dict:
	"""What a doctype's timeline leaves out: its controller's `timeline_config`, else the `crm_timeline_config` hook.

	Keys: `hide`, row types or log subtypes such as "view"; `hide_fields`, fieldnames whose
	change rows drop. The hook maps a doctype to the dotted path of such a dict.
	"""
	if (config := getattr(get_controller(doctype), "timeline_config", None)) is not None:
		return config
	if paths := frappe.get_hooks("crm_timeline_config", {}).get(doctype):
		return frappe.get_attr(paths[-1])
	return {}


def apply_timeline_config(doctype: str, rows: list[dict]) -> list[dict]:
	"""The rows the doctype's timeline config does not hide."""
	config = get_timeline_config(doctype)
	hide = set(config.get("hide", ()))
	hide_fields = set(config.get("hide_fields", ()))
	if not hide and not hide_fields:
		return rows
	return [row for row in rows if not is_hidden(row, hide, hide_fields)]


def is_hidden(row: dict, hide: set[str], hide_fields: set[str]) -> bool:
	data = row.get("data") or {}
	if row["type"] in hide or data.get("subtype") in hide:
		return True
	return row["type"] == "version" and data.get("fieldname") in hide_fields


def get_more_emails_from(rows: list[dict]) -> list[dict]:
	"""The records that lent emails to these rows and have older ones not in them, as {doctype, name}.

	A record lends only its first page of emails (get_other_record_rows), so a record that
	lent a full page is asked for one email past it.
	"""
	lent = Counter(
		(row["from_record"]["doctype"], row["from_record"]["name"])
		for row in rows
		if row["type"] == "email" and row.get("from_record")
	)
	return [
		{"doctype": doctype, "name": name}
		for (doctype, name), count in lent.items()
		if count >= EMAIL_PAGE_SIZE
		and frappe.has_permission(doctype, "read", name)
		and has_email_past(doctype, name, count)
	]


def has_email_past(doctype: str, name: str | int, start: int) -> bool:
	fields = "C.name, C.communication_date"
	return bool(get_communication_data(doctype, name, start=start, limit=1, fields=fields))
