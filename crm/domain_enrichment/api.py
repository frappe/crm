# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe

from crm.api.deprecation import moved_to
from crm.api.integrations import enrichment, ui


@frappe.whitelist()
@moved_to(enrichment.enrich)
def enrich(reference_doctype: str, reference_name: str) -> dict:
	return enrichment.enrich(reference_doctype, reference_name)


@frappe.whitelist()
@moved_to(enrichment.retry)
def retry(run: str) -> dict:
	return enrichment.retry(run)


@frappe.whitelist(methods=["POST"])
@moved_to(enrichment.undo)
def undo(reference_doctype: str, reference_name: str) -> dict:
	return enrichment.undo(reference_doctype, reference_name)


@frappe.whitelist()
@moved_to(enrichment.get_status)
def get_status(reference_doctype: str, reference_name: str) -> dict:
	return enrichment.get_status(reference_doctype, reference_name)


@frappe.whitelist()
@moved_to(ui.get_enriched_fields)
def get_enriched_fields(reference_doctype: str, reference_name: str) -> list[dict]:
	return ui.get_enriched_fields(reference_doctype, reference_name)
