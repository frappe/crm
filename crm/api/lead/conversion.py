import frappe
from frappe import _
from frappe.model.document import Document

from crm.api.inbox.writers import move_to_deal
from crm.api.integrations.ui import is_whatsapp_installed
from crm.api.whatsapp_conversation import move_conversations
from crm.automation.events import emit_lead_converted


def convert(
	lead: str,
	deal: dict | None = None,
	existing_contact: str | None = None,
	existing_organization: str | None = None,
	if_converted: str = "Fail",
	doc: Document | None = None,
) -> str:
	"""Convert a Lead into a Deal; return the Deal's name.

	`if_converted` decides what an already-converted Lead does: "Fail" (the default) refuses,
	"Return Existing" replays the first one - which is what makes an automation retry
	idempotent - and "Create" makes another Deal. A `doc` with `flags.ignore_permissions`
	skips the write check.
	"""
	validate_conversion_access(lead, doc)
	lead = lock_lead(lead)
	existing = existing_deal(lead.name)
	if existing and if_converted != "Create":
		return settle_converted(lead, existing, if_converted)
	if frappe.get_cached_value("CRM Lead Status", lead.status, "type") == "Lost":
		frappe.throw(_("Cannot convert a lead with status {0}").format(lead.status))

	organization = lead.create_organization(existing_organization)
	contact = lead.create_contact(existing_contact, False)
	link_contact_to_organization(contact, organization)
	new_deal = lead.create_deal(contact, organization, deal)
	mark_converted(lead)
	move_to_deal(lead.name, new_deal)
	if is_whatsapp_installed():
		move_conversations("CRM Lead", lead.name, "CRM Deal", new_deal)
	emit_lead_converted(lead, new_deal, contact, organization)
	return new_deal


def validate_conversion_access(lead: str, doc: Document | None = None):
	if doc and doc.flags.get("ignore_permissions"):
		return
	if not frappe.has_permission("CRM Lead", "write", lead):
		frappe.throw(_("Not allowed to convert Lead to Deal"), frappe.PermissionError)


def lock_lead(lead: str):
	"""Serialize concurrent conversions of the same Lead before reading its state."""
	table = frappe.qb.DocType("CRM Lead")
	frappe.qb.from_(table).select(table.name).where(table.name == lead).for_update().run()
	return frappe.get_doc("CRM Lead", lead)


def existing_deal(lead: str) -> str | None:
	return frappe.db.get_value("CRM Deal", {"lead": lead}, "name")


def settle_converted(lead, deal: str, if_converted: str) -> str:
	if if_converted == "Fail":
		frappe.throw(_("Lead {0} is already converted to Deal {1}").format(lead.name, deal))
	return deal


def link_contact_to_organization(contact: str, organization: str | None):
	"""List the contact under the organization, unless it already belongs to a company."""
	if organization and not frappe.db.get_value("Contact", contact, "company_name"):
		frappe.db.set_value("Contact", contact, "company_name", organization)


def mark_converted(lead):
	if frappe.db.exists("CRM Lead Status", "Qualified"):
		lead.db_set("status", "Qualified")
	lead.db_set("converted", 1)
	if lead.sla and frappe.db.exists("CRM Communication Status", "Replied"):
		lead.db_set("communication_status", "Replied")
