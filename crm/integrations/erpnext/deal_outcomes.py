# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

from functools import partial

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import escape_html

SETTINGS = "ERPNext CRM Settings"


def quotation_changed(doc: Document, method: str | None = None):
	"""Queue a Deal check when ERPNext explicitly marks a submitted Quotation Lost."""
	deal = doc.get("crm_deal")
	if not deal or doc.docstatus != 1 or doc.status != "Lost" or doc.flags.deal_loss_queued:
		return
	if doc.has_value_changed("status") and sync_enabled(frappe.get_cached_doc(SETTINGS)):
		schedule_outcome(deal, doc.doctype, doc.name, [doc.name])
		doc.flags.deal_loss_queued = True


def sales_order_submitted(doc: Document, method: str | None = None):
	"""Queue a Deal check for each Deal referenced by the submitted Sales Order's items."""
	quotations = sorted({item.prevdoc_docname for item in doc.get("items") if item.prevdoc_docname})
	if quotations and sync_enabled(frappe.get_cached_doc(SETTINGS)):
		frappe.db.after_commit.add(partial(queue_order_outcomes, doc.name, quotations))


def queue_order_outcomes(order: str, quotations: list[str]):
	"""Resolve the Sales Order's linked Deals after commit and queue each independently."""
	try:
		rows = frappe.get_list(
			"Quotation",
			filters={"name": ("in", quotations), "crm_deal": ("is", "set")},
			fields=["name", "crm_deal"],
			limit=len(quotations),
		)
	except Exception:
		frappe.logger("crm").exception("Could not look up linked Quotations for Sales Order %s", order)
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
		frappe.logger("crm").exception("Could not queue ERPNext Deal closure for %s", deal)


def sync_enabled(settings: Document) -> bool:
	"""Return whether this site opted in to local Deal closure."""
	return bool(
		settings.enabled
		and settings.get("close_deals_from_erpnext")
		and not settings.is_erpnext_in_different_site
	)


def apply_outcome(deal: str, source_type: str, source_name: str, quotations: list[str]):
	"""Recheck the source and linked Quotations before closing a Deal as the event actor."""
	settings = frappe.get_cached_doc(SETTINGS)
	if not sync_enabled(settings):
		return
	record = frappe.get_doc("CRM Deal", deal, for_update=True)
	record.check_permission("write")
	if status_type(record.status) in ("Won", "Lost"):
		return
	source = frappe.get_doc(source_type, source_name)
	source.check_permission("read")
	if source.docstatus != 1:
		return
	if source_type == "Sales Order" and has_ordered_quotation(deal, quotations):
		close_deal(record, settings.won_deal_status, "Won", source)
	elif is_final_quotation_loss(source, deal):
		close_deal(record, settings.lost_deal_status, "Lost", source, settings.default_deal_loss_reason)


def is_final_quotation_loss(source: Document, deal: str) -> bool:
	"""Ignore stale loss events and leave Deals with viable alternatives open."""
	return (
		source.doctype == "Quotation"
		and source.status == "Lost"
		and source.crm_deal == deal
		and not has_viable_quotation(deal)
	)


def status_type(status: str | None) -> str | None:
	"""Resolve a Deal stage's type, including custom stage names."""
	return frappe.get_cached_value("CRM Deal Status", status, "type") if status else None


def has_ordered_quotation(deal: str, quotations: list[str]) -> bool:
	"""Check submitted order coverage using the status that ERPNext computes."""
	return bool(
		frappe.db.exists(
			"Quotation",
			{
				"crm_deal": deal,
				"name": ("in", quotations),
				"docstatus": 1,
				"status": "Ordered",
			},
		)
	)


def has_viable_quotation(deal: str) -> bool:
	"""Check all alternatives after the worker has verified write access to the Deal."""
	filters = {"crm_deal": deal, "docstatus": ("<", 2)}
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
		message = _("Closed as Lost after ERPNext Quotation {0} was marked Lost.").format(
			escape_html(source.name)
		)
		message += "<br>" + escape_html(deal.lost_notes)
	else:
		message = _("Closed as Won after ERPNext Sales Order {0} was submitted.").format(
			escape_html(source.name)
		)
	deal.save()
	deal.add_comment(text=message)


def quotation_loss_details(quotation: Document) -> str:
	"""Capture both the selected ERPNext reasons and the optional explanation."""
	reasons = ", ".join(row.lost_reason for row in quotation.get("lost_reasons", []) if row.lost_reason)
	details = quotation.get("order_lost_reason")
	return "\n".join(filter(None, (reasons, details))) or _("ERPNext Quotation {0} was marked Lost.").format(
		quotation.name
	)
