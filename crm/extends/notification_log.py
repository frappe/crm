import frappe

from crm.api.generic_pages import get_url_to_page

SALES_ROLES = {"Sales User", "Sales Manager"}


def before_insert(doc, method=None):
	"""Point notifications at the record's CRM page instead of its Desk form.

	Notification Log's email and Desk's notification bell use `doc.link` when
	set, otherwise a Desk (`/app/...`) form URL. CRM users often have Desk
	access restricted, so their records link to CRM.
	See https://github.com/frappe/crm/issues/705.
	"""
	if doc.link or not links_to_crm(doc.for_user, doc.document_type):
		return

	doc.link = get_crm_link(doc.document_type, doc.document_name)


def links_to_crm(user: str | None, doctype: str | None) -> bool:
	"""CRM's own doctypes link to CRM for everyone, any other doctype only for CRM's sales users.

	So a Desk user of another app (an ERPNext System Manager) keeps Desk links for its doctypes.
	"""
	if not doctype:
		return False
	if frappe.get_meta(doctype).module in frappe.get_module_list("crm"):
		return True
	return bool(user) and not SALES_ROLES.isdisjoint(frappe.get_roles(user))


def get_crm_link(doctype: str, name: str | None) -> str | None:
	"""The record's CRM URL, or None when it does not open in CRM.

	A task opens its parent record on the Tasks tab, as in-app notifications do.
	"""
	if not name:
		return None

	tab = ""
	if doctype == "CRM Task":
		parent = frappe.db.get_value(
			"CRM Task", name, ["reference_doctype", "reference_docname"], as_dict=True
		)
		if parent and parent.reference_docname:
			doctype, name, tab = parent.reference_doctype, parent.reference_docname, "#tasks"

	url = get_url_to_page(doctype, name)
	return url and url + tab
