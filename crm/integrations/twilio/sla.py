import frappe
from frappe.utils import cint, convert_utc_to_system_timezone
from requests import RequestException
from twilio.base.exceptions import TwilioException

from crm.integrations.sla import VerifiedCall, fetch_with_retries, record_call_response

from .twilio_handler import Twilio


def enqueue_call_response(call_sid: str):
	frappe.enqueue(
		"crm.integrations.twilio.sla.record_child_call_response",
		queue="short",
		enqueue_after_commit=True,
		job_id=f"twilio-sla-call-response-{call_sid}",
		deduplicate=True,
		call_sid=call_sid,
	)


def record_child_call_response(call_sid: str):
	"""Credit the SLA from the dialled (child) leg as Twilio's API reports it.
	The status callback body is unsigned, so none of its values are used."""
	child = fetch_call(call_sid)
	if child and child.start_time and is_outgoing_twilio_call_log(child.parent_call_sid):
		record_call_response(verified_call(child))


def fetch_call(call_sid: str):
	client = Twilio.get_twilio_client()
	return fetch_with_retries(
		client.calls(call_sid).fetch, (TwilioException, RequestException), "Twilio call fetch for SLA failed"
	)


def is_outgoing_twilio_call_log(call_log: str | None) -> bool:
	if not call_log:
		return False
	values = frappe.db.get_value("CRM Call Log", call_log, ["type", "telephony_medium"])
	return values == ("Outgoing", "Twilio")


def verified_call(child) -> VerifiedCall:
	return VerifiedCall(
		call_log=child.parent_call_sid,
		to=child.to,
		answered_at=convert_utc_to_system_timezone(child.start_time).replace(tzinfo=None),
		talk_seconds=cint(child.duration),
		completed=child.status == "completed",
		outgoing=True,
	)
