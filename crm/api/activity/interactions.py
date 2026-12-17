import frappe
from frappe.utils import get_datetime, now_datetime

from crm.api.activity.reply_alerts import Reply, alert_assignees
from crm.api.inbox.writers import Message, add_inbound, clear
from crm.integrations.sla import set_communication_status

DIRECTION_FIELDS = {"Inbound": "last_inbound_at", "Outbound": "last_outbound_at"}
DIRECTION_STATUS = {
	"Inbound": ("auto_reopen_on_new_communication", "Open"),
	"Outbound": ("auto_mark_replied_on_response", "Replied"),
}


def record(
	doctype: str,
	docname: str,
	direction: str,
	at=None,
	reply: Reply | None = None,
	*,
	status_source: str | None = None,
	user: str | None = None,
):
	"""Record a message or call on a lead or deal. A `status_source` (Email, WhatsApp) sets the
	status, by `user` when we sent it. Calls pass none: only a verified call counts as a reply
	(`crm.integrations.sla.record_call_response`)."""
	if doctype not in ("CRM Lead", "CRM Deal") or direction not in DIRECTION_FIELDS:
		return

	field = DIRECTION_FIELDS[direction]
	at = get_datetime(at or now_datetime())
	newer = _set_if_newer(doctype, docname, field, at)

	routed = get_routed_record(doctype, docname)
	if routed != (doctype, docname):
		doctype, docname = routed
		newer = _set_if_newer(doctype, docname, field, at)

	if newer and status_source:
		update_communication_status(doctype, docname, direction, at, status_source, user)

	if reply and newer and direction == "Inbound":
		alert_assignees(doctype, docname, reply)
		add_inbound(
			doctype,
			docname,
			Message(
				reply.channel,
				reply.source_doctype,
				reply.source_name,
				at,
				reply.preview,
				reply.sender,
				reply.sender_name,
			),
		)

	if newer and direction == "Outbound":
		clear(doctype, docname, at)


def update_communication_status(
	doctype: str, docname: str, direction: str, at, source: str, user: str | None = None
):
	"""Follow the latest message only: an older one synced late does not change the status."""
	setting, status = DIRECTION_STATUS[direction]
	if not frappe.db.get_single_value("FCRM Settings", setting):
		return
	last = frappe.db.get_value(doctype, docname, list(DIRECTION_FIELDS.values()))
	if max(get_datetime(value) for value in last if value) > at:
		return
	set_communication_status(doctype, docname, status, source, user if direction == "Outbound" else None, at)


def get_routed_record(doctype: str, docname: str) -> tuple[str, str]:
	"""A converted lead's messages belong to its latest deal."""
	if doctype == "CRM Lead" and frappe.db.get_value("CRM Lead", docname, "converted"):
		if deal := get_latest_deal(docname):
			return "CRM Deal", deal
	return doctype, docname


def get_latest_deal(lead: str) -> str | None:
	deals = frappe.get_all(
		"CRM Deal", filters={"lead": lead}, order_by="creation desc", limit=1, pluck="name"
	)
	return deals[0] if deals else None


def get_awaiting_reply_since(last_inbound_at, last_outbound_at):
	if last_inbound_at and (not last_outbound_at or last_inbound_at > last_outbound_at):
		return last_inbound_at
	return None


def _set_if_newer(doctype: str, docname: str, field: str, at) -> bool:
	row = frappe.db.get_value(doctype, docname, list(DIRECTION_FIELDS.values()), as_dict=True)
	if not row or (row[field] and row[field] >= at):
		return False

	row[field] = at
	frappe.db.set_value(
		doctype,
		docname,
		{
			field: at,
			"awaiting_reply_since": get_awaiting_reply_since(row.last_inbound_at, row.last_outbound_at),
		},
		update_modified=False,
	)
	return True
