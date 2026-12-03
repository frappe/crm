# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe.permissions import get_valid_perms


@frappe.whitelist()
@frappe.validate_and_sanitize_search_inputs
def permitted_doctype_query(
	doctype: str, txt: str, searchfield: str, start: int, page_len: int, filters: dict | None = None
) -> list[list[str]]:
	"""Link query: return `[[name], ...]` for the document types the user's roles let them
	read, or create when `filters.ptype` is "create". An automation may only be built on these."""
	ptype = "create" if (filters or {}).get("ptype") == "create" else "read"
	matches = [[name] for name in permitted_doctypes(ptype) if (txt or "").lower() in name.lower()]
	return matches[start : start + page_len]


def permitted_doctypes(ptype: str) -> list[str]:
	perms = [perm for perm in get_valid_perms() if perm.parent and not perm.permlevel]
	return sorted({perm.parent for perm in perms if perm.get(ptype)})
