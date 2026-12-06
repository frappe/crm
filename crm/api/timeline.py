import frappe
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
