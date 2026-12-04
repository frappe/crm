from datetime import timedelta

import frappe
import requests
from frappe.utils import cint, get_datetime

from crm.integrations.exotel import handler
from crm.integrations.sla import VerifiedCall, fetch_with_retries, record_call_response
from crm.utils import normalize_phone


def enqueue_call_response(call_sid: str):
	frappe.enqueue(
		"crm.integrations.exotel.sla.record_exotel_call_response",
		queue="short",
		enqueue_after_commit=True,
		job_id=f"exotel-sla-call-response-{call_sid}",
		deduplicate=True,
		call_sid=call_sid,
	)


def record_exotel_call_response(call_sid: str):
	"""Credit the SLA from the call as Exotel's API reports it.
	The status callback is only guarded by a shared token, so none of its values are used."""
	call_log = frappe.db.get_value("CRM Call Log", call_sid, ["type", "telephony_medium", "to"], as_dict=True)
	if not call_log or (call_log.type, call_log.telephony_medium) != ("Outgoing", "Exotel"):
		return

	payload = fetch_call(call_sid)
	call = payload and parse_call(call_sid, payload)
	if call and normalize_phone(call.to) == normalize_phone(call_log.to):
		record_call_response(call)


def fetch_call(call_sid: str) -> dict | None:
	def get():
		response = requests.get(
			handler.get_exotel_endpoint(f"Calls/{call_sid}.json?details=true"), timeout=10
		)
		response.raise_for_status()
		return response.json()

	return fetch_with_retries(get, (requests.RequestException,), "Exotel call fetch for SLA failed")


def parse_call(call_sid: str, payload: dict) -> VerifiedCall | None:
	"""Read the call from Exotel's `Calls/{sid}.json?details=true` response.
	Times are account-local and taken as the system timezone."""
	call = payload.get("Call") or {}
	details = call.get("Details") or {}
	talk_seconds = conversation_seconds(details)
	if talk_seconds is None:
		frappe.log_error(title="Exotel call has no talk time", message=f"Call {call_sid}")
		return None
	if not call.get("EndTime"):
		return None

	return VerifiedCall(
		call_log=call_sid,
		to=call.get("To") or "",
		answered_at=get_datetime(call["EndTime"]) - timedelta(seconds=talk_seconds),
		talk_seconds=talk_seconds,
		completed=call.get("Status") == "completed" and details.get("Leg2Status") in (None, "", "completed"),
		outgoing=True,
	)


def conversation_seconds(details: dict) -> int | None:
	seconds = details.get("ConversationDuration")
	if seconds in (None, ""):
		legs = details.get("Legs") or []
		customer_leg = legs[1].get("Leg", {}) if len(legs) > 1 else {}
		seconds = customer_leg.get("OnCallDuration")
	return None if seconds in (None, "") else cint(seconds)
