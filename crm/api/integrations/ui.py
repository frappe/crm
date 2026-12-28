from typing import Literal

import frappe
from frappe import _
from frappe.utils import cstr
from werkzeug.wrappers import Response

from crm.integrations.recording import stream_recording


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def is_call_integration_enabled() -> dict:
	"""Return which calling integrations are on and the user's default one.

	Returns {integrations: {twilio, exotel}, default_calling_medium}; each integration is True
	when enabled, and default_calling_medium is "Twilio", "Exotel" or None.
	"""
	return {
		"integrations": {
			"twilio": bool(frappe.db.get_single_value("CRM Twilio Settings", "enabled")),
			"exotel": bool(frappe.db.get_single_value("CRM Exotel Settings", "enabled")),
		},
		"default_calling_medium": get_user_default_calling_medium(),
	}


@frappe.whitelist(methods=["POST"])
def set_default_calling_medium(medium: Literal["Twilio", "Exotel"]) -> str | None:
	"""Set the calling integration the current user calls with, and return it.

	medium: "Twilio" or "Exotel".
	"""
	if not frappe.db.exists("CRM Telephony Agent", frappe.session.user):
		frappe.get_doc(
			{
				"doctype": "CRM Telephony Agent",
				"user": frappe.session.user,
				"default_medium": medium,
			}
		).insert(ignore_permissions=True)
	else:
		frappe.db.set_value("CRM Telephony Agent", frappe.session.user, "default_medium", medium)

	return get_user_default_calling_medium()


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_recording_url(call_log_name: str) -> Response:
	"""Stream a call log's recording from its provider, so it plays in the browser.

	Passes the browser's Range request on, so the player can seek and show the duration.
	call_log_name: the CRM Call Log whose recording to play.
	"""
	return stream_recording(call_log_name)


# not read_only: it mints a live Twilio credential, so an agent must ask first
@frappe.whitelist(methods=["GET"])
def generate_access_token() -> dict:
	"""Return a Twilio access token for the browser's softphone.

	Returns {token}; {} when Twilio is off; {ok: False, error, detail} when the user
	has no Twilio number in their Telephony Agent.
	"""
	# imported here: the ERPNext and WhatsApp hooks load this module, and need no Twilio
	from crm.integrations.twilio.twilio_handler import Twilio

	twilio = Twilio.connect()
	if not twilio:
		return {}

	from_number = frappe.db.get_value("CRM Telephony Agent", frappe.session.user, "twilio_number")
	if not from_number:
		return {
			"ok": False,
			"error": "caller_phone_identity_missing",
			"detail": "Phone number is not mapped to the caller",
		}

	token = twilio.generate_voice_access_token(identity=frappe.session.user)
	return {"token": frappe.safe_decode(token)}


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_product_sync_status() -> dict:
	"""Return the ERPNext settings Logs tab: products, items, issues, counts.

	Returns {products: {count, rows}, items: {count, rows}, failed, unsynced}, at most 20
	rows each; {} without read on CRM Product.
	"""
	if not frappe.has_permission("CRM Product", "read"):
		return {}
	return {
		"products": erpnext_settings.get_products(),
		"items": erpnext_settings.get_synced_items(),
		"failed": erpnext_settings.get_open_sync_issues(),
		"unsynced": erpnext_settings.get_unsynced_counts(),
	}


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def can_view_quotations() -> bool:
	"""Return whether the user can read ERPNext Quotations: the deal Quotations tab."""
	return get_quotation_permission("read")


# POST too: page scripts ask it through page.call, which posts
@frappe.whitelist(methods=["GET", "POST"])
@frappe.read_only()
def can_create_quotations() -> bool:
	"""Return whether the user can create ERPNext Quotations: the Create button."""
	return get_quotation_permission("create")


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def is_whatsapp_enabled() -> bool:
	"""Return whether the WhatsApp app is installed and has an enabled CRM account."""
	if not frappe.db.exists("DocType", "WA Settings"):
		return False
	return bool(frappe.db.exists("WA Account", {"app": "crm", "disabled": 0}))


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def is_whatsapp_installed() -> bool:
	"""Return whether the WhatsApp app is installed."""
	return bool(frappe.db.exists("DocType", "WA Settings"))


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_enriched_fields(reference_doctype: str, reference_name: str) -> list[dict]:
	"""Return the fields the record's enrichment runs wrote, for the Data tab's icons.

	Covers every Completed run (a Reverted or Failed run wrote nothing that still
	stands); a field written by several runs is reported from the newest. A run
	records only the fields it changed, so a re-enrich that found the same values
	leaves the earlier run's entries in place. Each entry is ``{fieldname, label,
	value, edited, refreshes}``: ``value`` is what the newest run wrote, cast to the
	field's type so the client can compare it with an unsaved value; ``edited`` is
	whether the saved record no longer holds it (compared like ``Run.undo``);
	``refreshes`` is whether re-enriching overwrites the field even after the user
	edited it (an "Always refresh" mapping).
	reference_doctype: CRM Lead, CRM Deal or CRM Organization.
	reference_name: the record's name.
	"""
	# imported here: the ERPNext and WhatsApp hooks load this module, and need no crawler
	from crm.api.activity.activities import get_readable_fields
	from crm.api.integrations.enrichment import get_completed_runs, get_run_changes
	from crm.domain_enrichment.config import get_config
	from crm.domain_enrichment.doctype.crm_enrichment_run.crm_enrichment_run import restore_value
	from crm.domain_enrichment.mapper import POLICY_ALWAYS_REFRESH

	doc = frappe.get_doc(reference_doctype, reference_name)
	doc.check_permission("read")

	runs = get_completed_runs(reference_doctype, reference_name)
	if not runs:
		return []

	refreshed = {
		mapping.target_fieldname
		for mapping in get_config().mappings_by_doctype.get(reference_doctype, [])
		if mapping.write_policy == POLICY_ALWAYS_REFRESH
	}
	readable = get_readable_fields(reference_doctype)
	changes_by_run = get_run_changes(runs)
	out, seen = [], set()
	for run in runs:
		for change in changes_by_run.get(run, []):
			# Runs are newest first, so the first change seen for a field wins.
			if change.fieldname in seen:
				continue
			seen.add(change.fieldname)
			df = doc.meta.get_field(change.fieldname)
			if not df or change.fieldname not in readable:
				continue
			value = restore_value(df, change.new_value)
			out.append(
				{
					"fieldname": change.fieldname,
					"label": _(df.label),
					"value": value,
					"edited": cstr(doc.get(change.fieldname)) != cstr(value),
					"refreshes": change.fieldname in refreshed,
				}
			)
	return out


def get_user_default_calling_medium() -> str | None:
	"""The calling integration the current user calls with, or None."""
	return frappe.db.get_value("CRM Telephony Agent", frappe.session.user, "default_medium") or None


def get_quotation_permission(ptype: str) -> bool:
	"""Integration on and, same-site, the user holds `ptype` on ERPNext Quotation (remote is API-key governed)."""
	settings = frappe.get_single("ERPNext CRM Settings")
	if not settings.enabled:
		return False
	if settings.is_erpnext_in_different_site:
		return True
	return bool(frappe.has_permission("Quotation", ptype=ptype))


# imported last: the ERPNext CRM Settings module keeps moved_to wrappers to methods above
from crm.fcrm.doctype.erpnext_crm_settings import erpnext_crm_settings as erpnext_settings
