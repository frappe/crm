import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import escape_html

SETTINGS = "ERPNext CRM Settings"


def validate_quotation_deal(doc: Document, method: str | None = None):
	"""Let a user link a Quotation only to a Deal they can read. ERPNext hides the crm_deal field but
	still saves it, and a Customer can later be made from that Deal."""
	deal, has_deal_party = doc.get("crm_deal"), doc.get("quotation_to") == "CRM Deal"
	if doc.flags.ignore_permissions or not (deal or has_deal_party):
		return
	previous = get_previous_link(doc)
	if has_deal_party:
		validate_deal_party(doc, previous)
	# with ERPNext on another site, the field names a deal of that site's CRM
	if frappe.get_cached_doc(SETTINGS).is_erpnext_in_different_site:
		return
	if not deal or deal == previous.crm_deal or can_read_deal(deal):
		return
	# no error: the user cannot clear the field of a copied Quotation
	doc.crm_deal = previous.crm_deal
	frappe.msgprint(
		_("This Quotation is not linked to CRM Deal {0}, because you do not have access to it.").format(
			escape_html(deal)
		)
	)


def validate_deal_party(doc: Document, previous: dict):
	"""ERPNext shows the organization of a Deal that is the party."""
	party = doc.get("party_name")
	if (
		not party
		or (previous.quotation_to, previous.party_name) == ("CRM Deal", party)
		or can_read_deal(party)
	):
		return
	frappe.throw(
		_("You do not have access to CRM Deal {0}").format(escape_html(party)), frappe.PermissionError
	)


def get_previous_link(doc: Document) -> dict:
	"""The Deal fields this Quotation already had, or those of the Quotation that it amends or revises.

	The user must be able to change that one."""
	if not doc.is_new():
		before = doc.get_doc_before_save() or {}
		return frappe._dict(
			{field: before.get(field) for field in ("quotation_to", "party_name", "crm_deal")}
		)
	source, right = doc.get("amended_from"), "amend"
	if not source:
		source, right = doc.get("revision_of"), "write"
	if not source or not frappe.db.exists("Quotation", {"name": source, "docstatus": (">", 0)}):
		return frappe._dict()
	if not frappe.has_permission("Quotation", right, doc=source):
		return frappe._dict()
	fields = ["quotation_to", "party_name"]
	if frappe.get_meta("Quotation").has_field("crm_deal"):  # made when the integration is enabled
		fields.append("crm_deal")
	return frappe.db.get_value("Quotation", source, fields, as_dict=True)


def can_read_deal(deal: str) -> bool:
	return bool(frappe.db.exists("CRM Deal", deal) and frappe.has_permission("CRM Deal", "read", doc=deal))
