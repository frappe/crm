import frappe
from frappe import _

from crm.page_scripts import context, user_layout


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_my_page_layout(doctype: str) -> dict:
	"""Return your own layout of a doctype's record page, or {} when you have none.

	Returns the layout keys a page script takes, only those you set: {order: {tabs, panelSections,
	quickActions: [names]}, tabs: {name: {hidden, label, icon}}, panelSections: {name: {hidden,
	collapsed, sticky}}, quickActions: {name: {hidden, label, icon}}}. It applies on top of the team
	layout (the site's page scripts), for you only. get_script_context lists the names; panelSections
	name "fields" is the block of the Side Panel layout's field sections.
	doctype: the doctype whose record page it is, such as CRM Deal.
	"""
	check_doctype(doctype)
	return user_layout.get_layout(doctype)


@frappe.whitelist(methods=["POST"])
def save_my_page_layout(doctype: str, layout: dict) -> dict:
	"""Save your own layout of a doctype's record page; return it as kept.

	Replaces your whole layout: send every key you keep. Only you see it. A list's order puts its
	names first; hidden: false shows an item the team hid or that is off by default, unless a script
	hides it with a condition. label (60 characters at most) and icon (a lucide name, such as
	lucide-mail) rename a tab or quick action for you; leave them out to keep the team's. Team
	layouts are save_script's (System Manager); this one needs read on the doctype only. An empty
	layout removes yours.
	doctype: the doctype whose record page it is, such as CRM Deal.
	layout: {order, tabs, panelSections, quickActions} as get_my_page_layout returns it.
	"""
	check_doctype(doctype)
	return user_layout.save_layout(doctype, layout)


@frappe.whitelist(methods=["POST"])
def reset_my_page_layout(doctype: str) -> dict:
	"""Remove your own layout of a doctype's record page; return the removed one.

	The page shows the team layout again, with the team's tab and quick action names and icons.
	Save the returned layout to undo.
	doctype: the doctype whose record page it is, such as CRM Deal.
	"""
	check_doctype(doctype)
	return user_layout.reset_layout(doctype)


def check_doctype(doctype: str):
	context.check_page_doctype(doctype)
	if not frappe.has_permission(doctype, "read"):
		frappe.throw(_("You cannot read {0}").format(_(doctype)), frappe.PermissionError)
