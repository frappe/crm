import frappe
from frappe.model.document import Document

# set only by the SLA, never by the user's save
SERVER_SET_FIELDS = (
	"sla_creation",
	"response_by",
	"first_responded_on",
	"first_response_time",
	"last_responded_on",
	"last_response_time",
	"sla_status",
	"rolling_responses",
)


def keep_server_set_fields(doc: Document):
	"""Undo what a save sent for the SLA fields; the SLA sets them later.
	A record created in a web request starts with them empty, unless it is a deal that copies its
	lead's (`copies_lead_sla`). Server code outside a request, such as a data import, may set them."""
	if not doc.is_new():
		stored = doc.get_latest()
		doc.update({field: copy_value(stored.get(field)) for field in SERVER_SET_FIELDS})
	elif getattr(frappe.local, "request", None) and not doc.flags.copies_lead_sla:
		doc.update({field: [] if field == "rolling_responses" else None for field in SERVER_SET_FIELDS})


def without_server_set_fields(values: dict) -> dict:
	return {field: value for field, value in values.items() if field not in SERVER_SET_FIELDS}


def copy_value(value):
	"""A table's rows as new dicts, so the stored record's rows stay its own."""
	return [row.as_dict() for row in value] if isinstance(value, list) else value
