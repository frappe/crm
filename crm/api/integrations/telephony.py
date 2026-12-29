import frappe
import requests
from frappe import _
from frappe.model.document import Document

from crm.integrations.phone_lookup import find_contact_by_phone_number
from crm.utils import sales_user_only

TASK_FIELDS = ("title", "description", "assigned_to", "due_date", "status", "priority")


@frappe.whitelist(methods=["POST"])
def add_note_to_call_log(call_sid: str, note: dict) -> Document:
	"""Create or update a note and link it to a call log; returns the FCRM Note.

	Needs write on the call log, and on the note when it exists.
	call_sid: the CRM Call Log's name.
	note: {"title", "content"} for a new note, or {"name", "content"} to change one.
	"""
	if not frappe.has_permission("CRM Call Log", "write", call_sid):
		frappe.throw(_("Not permitted"), frappe.PermissionError)

	if not note.get("name"):
		_note = frappe.get_doc(
			{
				"doctype": "FCRM Note",
				"title": note.get("title", "Call Note"),
				"content": note.get("content"),
			}
		).insert(ignore_permissions=True)
	else:
		_note = frappe.set_value("FCRM Note", note.get("name"), "content", note.get("content"))

	call_log = frappe.get_cached_doc("CRM Call Log", call_sid)
	call_log.link_with_reference_doc("FCRM Note", _note.name)
	call_log.save(ignore_permissions=True)

	return _note


@frappe.whitelist(methods=["POST"])
def add_task_to_call_log(call_sid: str, task: dict) -> Document:
	"""Create or update a task and link it to a call log; returns the CRM Task.

	Needs write on the call log, and on the task when it exists.
	call_sid: the CRM Call Log's name.
	task: the task's fields: title, description, assigned_to, due_date, status and priority;
		with name, only the fields given change on that task.
	"""
	if not frappe.has_permission("CRM Call Log", "write", call_sid):
		frappe.throw(_("Not permitted"), frappe.PermissionError)

	values = {key: task[key] for key in TASK_FIELDS if key in task}
	if not task.get("name"):
		_task = frappe.get_doc({"doctype": "CRM Task", **values}).insert(ignore_permissions=True)
	else:
		_task = frappe.get_doc("CRM Task", task.get("name"))
		_task.check_permission("write")
		_task.update(values)
		_task.save()

	call_log = frappe.get_doc("CRM Call Log", call_sid)
	call_log.link_with_reference_doc("CRM Task", _task.name)
	call_log.save(ignore_permissions=True)

	return _task


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_contact_by_phone_number(phone_number: str) -> dict:
	"""Return the Contact, Lead or Deal the user can read with this phone number.

	Returns {name, full_name, image, mobile_no}, plus lead or deal when the match is one, so
	telephony callers can pick the record to link; with no match, only mobile_no.
	phone_number: a phone number in any format.
	"""
	return find_contact_by_phone_number(phone_number, readable_only=True)


@frappe.whitelist(methods=["POST"])
@sales_user_only
def make_a_call(to_number: str) -> dict:
	"""Call a number through Exotel: Exotel rings the user's phone, then connects it.

	Returns Exotel's Call object (Sid, From, To, Status, ...) plus CallSid and
	call_log_creation_failed. Throws when Exotel is off, the user's Telephony Agent
	lacks an Exotel number or mobile number, or Exotel refuses the call.
	to_number: the number to call.
	"""
	if not exotel.is_integration_enabled():
		frappe.throw(_("Please setup Exotel integration"), title=_("Integration Not Enabled"))

	from_number, caller_id = get_exotel_caller(frappe.session.user)
	response = post_exotel_call(from_number, to_number, caller_id)
	call_details = response.json().get("Call", {})
	call_details["CallSid"] = call_details.get("Sid", "")
	call_details["call_log_creation_failed"] = not create_outgoing_call_log(call_details)
	return call_details


def get_exotel_caller(user: str) -> tuple[str, str]:
	"""The user's mobile number and Exotel number (caller ID); throws when one is missing."""
	from_number, caller_id = frappe.get_value(
		"CRM Telephony Agent", {"user": user}, ["mobile_no", "exotel_number"]
	) or (None, None)

	if not caller_id:
		frappe.throw(
			_("You do not have Exotel Number set in your Telephony Agent"), title=_("Exotel Number Missing")
		)
	if caller_id not in get_exophones():
		frappe.throw(_("Exotel Number {0} is not valid").format(caller_id), title=_("Invalid Exotel Number"))
	if not from_number:
		frappe.throw(
			_("You do not have mobile number set in your Telephony Agent"), title=_("Mobile Number Missing")
		)
	return from_number, caller_id


def get_exophones() -> list[str]:
	"""The account's Exotel numbers; throws when Exotel cannot be reached."""
	try:
		return exotel.get_all_exophones()
	except (requests.exceptions.RequestException, ValueError):
		frappe.log_error(title="Error while reading Exotel numbers")
		frappe.throw(_("Could not reach Exotel. Try again."), title=_("Exotel Exception"))


def post_exotel_call(from_number: str, to_number: str, caller_id: str) -> requests.Response:
	"""Ask Exotel to connect the two numbers; throws when Exotel answers with an error."""
	record_call = frappe.db.get_single_value("CRM Exotel Settings", "record_call")
	try:
		response = requests.post(
			exotel.get_exotel_endpoint("Calls/connect.json?details=true"),
			data={
				"From": from_number,
				"To": to_number,
				"CallerId": caller_id,
				"Record": "true" if record_call else "false",
				"StatusCallback": exotel.get_status_updater_url(),
				"StatusCallbackEvents[0]": "terminal",
				"StatusCallbackEvents[1]": "answered",
			},
			auth=exotel.get_exotel_auth(),
			timeout=exotel.EXOTEL_TIMEOUT,
		)
	except requests.exceptions.RequestException:
		frappe.log_error(title="Error while calling Exotel")
		frappe.throw(_("Could not reach Exotel. Try again."), title=_("Exotel Exception"))

	if not response.ok:
		frappe.throw(get_exotel_error(response), title=_("Exotel Exception"))
	return response


def get_exotel_error(response: requests.Response) -> str:
	"""Exotel's own error message, else the HTTP status."""
	try:
		message = (response.json().get("RestException") or {}).get("Message")
	except ValueError:
		message = None
	return message or _("Exotel could not place the call (HTTP {0})").format(response.status_code)


def create_outgoing_call_log(call: dict) -> bool:
	"""Log the call Exotel placed; returns False when the log could not be made."""
	try:
		exotel.create_call_log(
			call_id=call.get("Sid"),
			from_number=call.get("From"),
			to_number=call.get("To"),
			medium=call.get("PhoneNumberSid"),
			call_type="Outgoing",
			agent=frappe.session.user,
		)
		return True
	except Exception:
		frappe.db.rollback()
		frappe.log_error(title="Error while creating Exotel call log")
		frappe.db.commit()  # keep the error log after the rollback  # nosemgrep
		return False


# imported last: the Exotel handler keeps a moved_to wrapper to make_a_call above
from crm.integrations.exotel import handler as exotel
