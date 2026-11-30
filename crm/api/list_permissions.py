import frappe

LIST_PERMISSION_TYPES = ("create", "write", "delete", "submit", "cancel", "export", "import")


def get_list_permissions(doctype: str) -> dict[str, bool]:
	"""What the user may do on a doctype's list: each of LIST_PERMISSION_TYPES mapped to a bool.

	submit and cancel are False unless the doctype is submittable, import unless it allows
	import, and create when the doctype is marked "User Cannot Create" (in_create).
	A permission limited to the user's own records counts; the server still checks each record.
	"""
	meta = frappe.get_meta(doctype)
	skipped = {"create"} if meta.in_create else set()
	if not meta.is_submittable:
		skipped.update(("submit", "cancel"))
	if not meta.allow_import:
		skipped.add("import")
	return {
		ptype: ptype not in skipped and bool(frappe.has_permission(doctype, ptype))
		for ptype in LIST_PERMISSION_TYPES
	}
