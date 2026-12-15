import frappe
from frappe import _
from frappe.utils import add_to_date, now_datetime

MAX_DURATION = 24 * 60 * 60
LOGGED_CALL_FIELDS = (
	"name",
	"type",
	"status",
	"duration",
	"from",
	"to",
	"start_time",
	"end_time",
	"caller",
	"receiver",
	"note",
	"reference_doctype",
	"reference_docname",
)


def log_call(
	reference_doctype: str,
	reference_name: str,
	call_type: str,
	duration: int,
	note: str | None,
	status: str,
	from_number: str | None,
	to_number: str | None,
) -> dict:
	"""Make a manual CRM Call Log and its note. Numbers left out come from the user and the record."""
	frappe.has_permission(reference_doctype, "write", reference_name, throw=True)
	if not 0 <= duration <= MAX_DURATION:
		frappe.throw(_("Duration must be between 0 and {0} seconds.").format(MAX_DURATION))

	outgoing = call_type == "Outgoing"
	user_number = get_number("User", frappe.session.user)
	record_number = get_number(reference_doctype, reference_name)
	end_time = now_datetime()
	call = frappe.get_doc(
		{
			"doctype": "CRM Call Log",
			"telephony_medium": "Manual",
			"type": call_type,
			"status": status,
			"duration": duration,
			"from": from_number or (user_number if outgoing else record_number),
			"to": to_number or (record_number if outgoing else user_number),
			"caller": frappe.session.user if outgoing else None,
			"receiver": None if outgoing else frappe.session.user,
			"start_time": add_to_date(end_time, seconds=-duration),
			"end_time": end_time,
			"reference_doctype": reference_doctype,
			"reference_docname": reference_name,
			"note": add_note(reference_doctype, reference_name, note) if note else None,
		}
	).insert()
	return {field: call.get(field) for field in LOGGED_CALL_FIELDS}


def get_number(doctype: str, name: str) -> str | None:
	"""The mobile number of a user, lead or deal, else its phone."""
	numbers = frappe.db.get_value(doctype, name, ["mobile_no", "phone"], as_dict=True) or {}
	return numbers.get("mobile_no") or numbers.get("phone")


def add_note(reference_doctype: str, reference_name: str, content: str) -> str:
	note = frappe.get_doc(
		{
			"doctype": "FCRM Note",
			"title": _("Call Note"),
			"content": content,
			"reference_doctype": reference_doctype,
			"reference_docname": reference_name,
		}
	).insert()
	return note.name
