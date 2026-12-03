# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe.permissions import get_valid_perms


@frappe.whitelist(methods=["GET"])
def get_permitted_doctypes() -> dict[str, list[str]]:
	"""Return `{"read": [...], "create": [...]}`: the document types the user's roles let them
	read and create, which are the ones their automations may be built on."""
	perms = [perm for perm in get_valid_perms() if perm.parent and not perm.permlevel]
	return {ptype: sorted({perm.parent for perm in perms if perm.get(ptype)}) for ptype in ("read", "create")}
