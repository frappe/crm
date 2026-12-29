import frappe
from frappe import _
from frappe.model.document import Document
from frappe.permissions import has_user_permission

from crm.api.inbox.writers import move_to_deal
from crm.api.integrations.ui import is_whatsapp_installed
from crm.api.whatsapp_conversation import move_conversations
from crm.automation.events import emit_lead_converted
from crm.fcrm.doctype.crm_status_change_log.crm_status_change_log import add_status_change_log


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

	if not is_trusted(doc):
		validate_status_workflow(lead)
		deal = {**get_permitted_values(deal or {}), "lead": lead.name}
	contact = lead.create_contact(existing_contact, False)
	organization = lead.create_organization(existing_organization)
	new_deal = lead.create_deal(
		contact, organization, deal, None if is_trusted(doc) else check_user_permissions
	)
	mark_converted(lead)
	move_to_deal(lead.name, new_deal)
	if is_whatsapp_installed():
		move_conversations("CRM Lead", lead.name, "CRM Deal", new_deal)
	emit_lead_converted(lead, new_deal, contact, organization)
	return new_deal


def validate_conversion_access(lead: str, doc: Document | None = None):
	if is_trusted(doc):
		return
	if not frappe.has_permission("CRM Lead", "write", lead):
		frappe.throw(_("Not allowed to convert Lead to Deal"), frappe.PermissionError)


def is_trusted(doc: Document | None) -> bool:
	return bool(doc and doc.flags.get("ignore_permissions"))


def get_permitted_values(values: dict) -> dict:
	"""The deal values the user's permission levels let them set."""
	deal = frappe.new_doc("CRM Deal")
	permlevels = {0, *deal.get_permlevel_access("write")}
	return {
		key: value
		for key, value in values.items()
		if not (field := deal.meta.get_field(key)) or field.permlevel in permlevels
	}


def check_user_permissions(deal: Document):
	"""The deal is saved without permission checks, as its owner can be someone else, so the user's
	own limits on every record it links to are checked here."""
	if not has_user_permission(deal, strict=False):
		frappe.throw(_("Not permitted"), frappe.PermissionError)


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


def will_qualify(lead: Document) -> bool:
	return lead.status != "Qualified" and bool(frappe.db.exists("CRM Lead Status", "Qualified"))


def validate_status_workflow(lead: Document):
	"""mark_converted does not save the lead, so a Workflow on its status is checked here, before
	anything is created."""
	if not will_qualify(lead):
		return
	qualified = frappe.get_doc("CRM Lead", lead.name)
	qualified._doc_before_save = lead
	qualified.status = "Qualified"
	qualified._action = "save"
	qualified.validate_workflow()


def mark_converted(lead: Document):
	if will_qualify(lead):
		# no save: it would check fields that a conversion does not need
		lead._doc_before_save = frappe.get_doc("CRM Lead", lead.name)
		lead.status = "Qualified"
		add_status_change_log(lead)
		lead.update_child_table("status_change_log")
		lead.db_set("status", "Qualified")
	lead.db_set("converted", 1)
	if lead.sla and frappe.db.exists("CRM Communication Status", "Replied"):
		lead.db_set("communication_status", "Replied")
