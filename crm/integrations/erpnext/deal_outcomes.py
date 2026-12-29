# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

from functools import partial

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import escape_html

SETTINGS = "ERPNext CRM Settings"


def validate_quotation_deal(doc: Document, method: str | None = None):
	"""Let a user link a Quotation only to a Deal they can read. ERPNext hides the crm_deal field but
	still saves it, and the Quotation can later close that Deal."""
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

	The user must be able to change that one, which can already close its Deal."""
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


def quotation_changed(doc: Document, method: str | None = None):
	"""Queue a Deal check when a submitted Quotation is marked Lost or cancelled."""
	deal = doc.get("crm_deal")
	if not deal or doc.flags.deal_outcome_queued or not is_closing_change(doc):
		return
	if sync_enabled(frappe.get_cached_doc(SETTINGS)):
		schedule_outcome(deal, doc.doctype, doc.name, [doc.name])
		doc.flags.deal_outcome_queued = True


def is_closing_change(doc: Document) -> bool:
	"""Return whether the Quotation was just cancelled or just marked Lost."""
	if doc.docstatus == 2:
		return doc.has_value_changed("docstatus")
	return doc.docstatus == 1 and doc.status == "Lost" and doc.has_value_changed("status")


def sales_order_submitted(doc: Document, method: str | None = None):
	"""Queue a Deal check for each Deal referenced by the submitted Sales Order's items."""
	quotations = sorted({item.prevdoc_docname for item in doc.get("items") if item.prevdoc_docname})
	if quotations and sync_enabled(frappe.get_cached_doc(SETTINGS)):
		frappe.db.after_commit.add(partial(queue_order_outcomes, doc.name, quotations))


def queue_order_outcomes(order: str, quotations: list[str]):
	"""Resolve the Sales Order's linked Deals after commit and queue each independently."""
	try:
		rows = frappe.db.get_values(
			"Quotation",
			{"name": ("in", quotations), "crm_deal": ("is", "set")},
			["name", "crm_deal"],
			as_dict=True,
		)
	except Exception:
		frappe.log_error(f"Could not look up Quotations for Sales Order {order}", defer_insert=True)
		return
	deals = {}
	for row in rows:
		deals.setdefault(row.crm_deal, []).append(row.name)
	for deal, linked in deals.items():
		enqueue_outcome(deal, "Sales Order", order, linked)


def schedule_outcome(deal: str, source_type: str, source_name: str, quotations: list[str]):
	"""Dispatch only after the ERPNext transaction succeeds."""
	frappe.db.after_commit.add(partial(enqueue_outcome, deal, source_type, source_name, quotations))


def enqueue_outcome(deal: str, source_type: str, source_name: str, quotations: list[str]):
	"""Log dispatch failures without affecting the completed ERPNext transaction."""
	try:
		frappe.enqueue(
			apply_outcome, deal=deal, source_type=source_type, source_name=source_name, quotations=quotations
		)
	except Exception:
		frappe.log_error(f"Could not queue ERPNext Deal closure for {deal}", defer_insert=True)


def sync_enabled(settings: Document) -> bool:
	"""Return whether this site opted in to local Deal closure."""
	return bool(
		settings.enabled
		and settings.get("close_deals_from_erpnext")
		and not settings.is_erpnext_in_different_site
	)


def apply_outcome(deal: str, source_type: str, source_name: str, quotations: list[str]):
	"""Recheck ERPNext state and close the Deal on behalf of the site's opt-in."""
	settings = frappe.get_cached_doc(SETTINGS)
	if not sync_enabled(settings):
		return
	record = frappe.get_doc("CRM Deal", deal, for_update=True)
	if status_type(record.status) in ("Won", "Lost"):
		return
	if source_type == "Sales Order":
		order = frappe.get_doc("Sales Order", source_name)
		if order.docstatus == 1:
			close_deal(record, settings.won_deal_status, "Won", order)
	elif lost := final_lost_quotation(deal):
		close_deal(record, settings.lost_deal_status, "Lost", lost, settings.default_deal_loss_reason)


def final_lost_quotation(deal: str) -> Document | None:
	"""Return the latest Lost Quotation once no viable alternative is left."""
	if has_viable_quotation(deal):
		return None
	name = frappe.db.get_value(
		"Quotation", {"crm_deal": deal, "docstatus": 1, "status": "Lost"}, "name", order_by="modified desc"
	)
	return frappe.get_doc("Quotation", name) if name else None


def status_type(status: str | None) -> str | None:
	"""Resolve a Deal stage's type, including custom stage names."""
	return frappe.get_cached_value("CRM Deal Status", status, "type") if status else None


def has_viable_quotation(deal: str) -> bool:
	"""Check whether any submitted Quotation of the Deal is still ordered or open."""
	filters = {"crm_deal": deal, "docstatus": 1}
	if frappe.db.exists("Quotation", {**filters, "status": ("in", ("Ordered", "Partially Ordered"))}):
		return True
	if frappe.get_meta("Quotation").has_field("is_active"):
		filters["is_active"] = 1
	filters["status"] = ("not in", ("Lost", "Expired", "Cancelled"))
	return bool(frappe.db.exists("Quotation", filters))


def close_deal(deal: Document, stage: str, outcome: str, source: Document, loss_reason: str | None = None):
	"""Save through standard Deal validation and record the source in its timeline."""
	if status_type(stage) != outcome:
		frappe.throw(_("Configure a valid {0} stage for ERPNext Deal closure.").format(_(outcome)))
	deal.status = stage
	if outcome == "Lost":
		deal.lost_reason = loss_reason
		deal.lost_notes = quotation_loss_details(source)
	deal.flags.ignore_permissions = True
	deal.flags.skip_erpnext_customer = True
	deal.save()
	deal.add_comment("Info", text=closure_message(deal, outcome, source))


def closure_message(deal: Document, outcome: str, source: Document) -> str:
	"""Describe the ERPNext event that closed the Deal, escaped for the timeline."""
	if outcome == "Won":
		return _("Closed as Won after ERPNext Sales Order {0} was submitted.").format(
			escape_html(source.name)
		)
	message = _("Closed as Lost after ERPNext Quotation {0} was marked Lost.").format(
		escape_html(source.name)
	)
	return message + "<br>" + escape_html(deal.lost_notes).replace("\n", "<br>")


def quotation_loss_details(quotation: Document) -> str:
	"""Capture both the selected ERPNext reasons and the optional explanation."""
	reasons = ", ".join(row.lost_reason for row in quotation.get("lost_reasons", []) if row.lost_reason)
	details = quotation.get("order_lost_reason")
	return "\n".join(part for part in (reasons, details) if part) or _(
		"ERPNext Quotation {0} was marked Lost."
	).format(quotation.name)
