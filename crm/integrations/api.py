import frappe
from werkzeug.wrappers import Response

from crm.api.deprecation import moved_to
from crm.api.integrations import telephony, ui
from crm.api.integrations.ui import get_user_default_calling_medium  # released import path
from crm.integrations.phone_lookup import (  # released import paths
	find_by_phone,
	find_contact_by_phone_number,
	find_contact_lead_or_deal_from_number,
)


@frappe.whitelist(methods=["GET"])
@moved_to(ui.is_call_integration_enabled)
def is_call_integration_enabled() -> dict:
	return ui.is_call_integration_enabled()


@frappe.whitelist(methods=["POST"])
@moved_to(ui.set_default_calling_medium)
def set_default_calling_medium(medium: str) -> str | None:
	return ui.set_default_calling_medium(medium)


@frappe.whitelist(methods=["POST"])
@moved_to(telephony.add_note_to_call_log)
def add_note_to_call_log(call_sid: str, note: dict):
	return telephony.add_note_to_call_log(call_sid, note)


@frappe.whitelist(methods=["POST"])
@moved_to(telephony.add_task_to_call_log)
def add_task_to_call_log(call_sid: str, task: dict):
	return telephony.add_task_to_call_log(call_sid, task)


@frappe.whitelist(methods=["GET"])
@moved_to(telephony.get_contact_by_phone_number)
def get_contact_by_phone_number(phone_number: str) -> dict:
	return telephony.get_contact_by_phone_number(phone_number)


@frappe.whitelist(methods=["GET"])
@moved_to(ui.get_recording_url)
def get_recording_url(call_log_name: str) -> Response:
	return ui.get_recording_url(call_log_name)
