import frappe
from frappe.permissions import rights

# add_roles skips a role that already has a row, so rows earlier releases created change here.
REMOVED = [("WA Settings", "Sales User")]
MADE_READ_ONLY = [("WA Profile", "Sales User")]
FULL = ("read", "write", "create", "delete", "share", "email", "print", "report", "export")
RAISED = {
	("WA Account", "Sales Manager"): dict.fromkeys(FULL, 1),
	("WA Flow", "Sales Manager"): dict.fromkeys(FULL, 1),
	# delete_flow deletes only Draft Flows; a plain delete would skip that rule.
	("WA Flow", "Sales User"): {**dict.fromkeys(FULL, 1), "delete": 0},
}


def execute():
	"""Bring the sales-role rows on whatsapp DocTypes to what add_roles now gives."""
	for doctype, role in REMOVED:
		frappe.db.delete("Custom DocPerm", {"parent": doctype, "role": role})

	read_only = {right: 0 for right in rights if right not in ("select", "read")}
	for doctype, role in MADE_READ_ONLY:
		frappe.db.set_value("Custom DocPerm", {"parent": doctype, "role": role}, read_only)

	for (doctype, role), values in RAISED.items():
		frappe.db.set_value("Custom DocPerm", {"parent": doctype, "role": role, "permlevel": 0}, values)

	for doctype in {doctype for doctype, _role in [*REMOVED, *MADE_READ_ONLY, *RAISED]}:
		frappe.clear_cache(doctype=doctype)
