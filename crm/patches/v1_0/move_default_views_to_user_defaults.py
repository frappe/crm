import frappe

from crm.fcrm.doctype.crm_view_settings.crm_view_settings import get_default_view_key

GLOBAL = "__default"


def execute():
	"""Move each "Set As Default" flag from a view's row to a frappe.defaults value.

	A user's own flagged view becomes that user's default. A flagged view with an empty user was
	everyone's default and who set it is unknown, so it becomes the global default, which every user
	without a default of their own gets. A view whose user is not set (NULL) is no one's and is
	dropped. The newest flag wins.
	"""
	frappe.only_for("System Manager")
	views = frappe.get_list(
		"CRM View Settings",
		filters={"is_default": 1, "dt": ("is", "set")},
		fields=["name", "dt", "user"],
		limit_page_length=0,
		order_by="modified asc, name asc",
	)
	defaults = {}
	for view in views:
		parent = GLOBAL if view.user == "" else view.user
		if parent:
			defaults[(view.dt, parent)] = view.name

	for (doctype, parent), name in defaults.items():
		if parent == GLOBAL or frappe.db.exists("User", parent):
			frappe.defaults.set_default(get_default_view_key(doctype), name, parent)

	frappe.db.set_value("CRM View Settings", {"is_default": 1}, "is_default", 0, update_modified=False)
