import frappe
from frappe.query_builder import DocType
from frappe.query_builder.functions import Max
from frappe.utils import get_datetime

MAX_NAMES = 50
EMAIL_TYPES = ("Communication", "Automated Message")
# Comment types the timeline shows as these row types
COMMENT_ROW_TYPES = {"Comment": "comment", "Attachment": "attachment_log"}
# records that point at a lead or deal by reference_docname; WhatsApp only with its app
REFERENCE_ROW_TYPES = {
	"FCRM Note": "note",
	"CRM Task": "task",
	"CRM Call Log": "call",
	"WA Message": "whatsapp",
}


def get_last_activities(doctype: str, names: list[str | int], limit: int) -> list[dict]:
	"""The newest activity of each readable record, stalest record first."""
	records = frappe.get_list(
		doctype, filters={"name": ["in", names]}, fields=["name", "creation"], limit_page_length=len(names)
	)
	if not records:
		return []
	# sources hold an autoincrement name as a string
	names_by_key = {str(record.name): record.name for record in records}
	# a record's creation is its first timeline row, a "log"
	latest = {str(record.name): (get_datetime(record.creation), "log") for record in records}
	for row_type, name, timestamp in get_activity_times(doctype, list(latest)):
		# MariaDB matches names without case, so a source may spell one differently
		newest = latest.get(str(name))
		if newest and timestamp and get_datetime(timestamp) > newest[0]:
			latest[str(name)] = (get_datetime(timestamp), row_type)
	rows = [
		{"name": names_by_key[key], "last_activity": when, "type": row_type}
		for key, (when, row_type) in latest.items()
	]
	return sorted(rows, key=lambda row: row["last_activity"])[:limit]


def get_activity_times(doctype: str, names: list[str]):
	"""(row type, record name, newest timestamp) for each source the record's timeline reads."""
	yield from get_email_times(doctype, names)
	yield from get_comment_times(doctype, names)
	yield from get_version_times(doctype, names)
	for reference_doctype, row_type in REFERENCE_ROW_TYPES.items():
		if frappe.db.exists("DocType", reference_doctype) and frappe.has_permission(
			reference_doctype, "read"
		):
			yield from get_reference_times(reference_doctype, row_type, doctype, names)
			if reference_doctype == "CRM Call Log":
				yield from get_linked_call_times(doctype, names)


# Emails, comments and versions belong to the record: the timeline shows them to whoever reads it.
def get_email_times(doctype: str, names: list[str]):
	communication, link = DocType("Communication"), DocType("Communication Link")
	referenced = (
		frappe.qb.from_(communication)
		.select(communication.reference_name, Max(communication.communication_date))
		.where(communication.communication_type.isin(EMAIL_TYPES))
		.where(communication.reference_doctype == doctype)
		.where(communication.reference_name.isin(names))
		.groupby(communication.reference_name)
		.run()
	)
	linked = (
		frappe.qb.from_(communication)
		.join(link)
		.on(link.parent == communication.name)
		.select(link.link_name, Max(communication.communication_date))
		.where(communication.communication_type.isin(EMAIL_TYPES))
		.where(link.link_doctype == doctype)
		.where(link.link_name.isin(names))
		.groupby(link.link_name)
		.run()
	)
	for name, timestamp in referenced + linked:
		yield "email", name, timestamp


def get_comment_times(doctype: str, names: list[str]):
	comment = DocType("Comment")
	rows = (
		frappe.qb.from_(comment)
		.select(comment.comment_type, comment.reference_name, Max(comment.creation))
		.where(comment.comment_type.isin(list(COMMENT_ROW_TYPES)))
		.where(comment.reference_doctype == doctype)
		.where(comment.reference_name.isin(names))
		.groupby(comment.comment_type, comment.reference_name)
		.run()
	)
	for comment_type, name, timestamp in rows:
		yield COMMENT_ROW_TYPES[comment_type], name, timestamp


def get_version_times(doctype: str, names: list[str]):
	version = DocType("Version")
	rows = (
		frappe.qb.from_(version)
		.select(version.docname, Max(version.creation))
		.where(version.ref_doctype == doctype)
		.where(version.docname.isin(names))
		.groupby(version.docname)
		.run()
	)
	for name, timestamp in rows:
		yield "version", name, timestamp


def get_reference_times(reference_doctype: str, row_type: str, doctype: str, names: list[str]):
	"""The newest readable `reference_doctype` row that points at each record."""
	filters = {"reference_doctype": doctype, "reference_docname": ["in", names]}
	if reference_doctype == "WA Message" and frappe.get_meta(reference_doctype).has_field("reaction"):
		# the timeline folds a reaction onto its message; only a message stores NULL, a removed reaction ""
		filters["reaction"] = None
	rows = frappe.get_list(
		reference_doctype,
		filters=filters,
		fields=["reference_docname", {"MAX": "creation", "as": "timestamp"}],
		group_by="reference_docname",
		limit_page_length=len(names),
	)
	for row in rows:
		yield row_type, row.reference_docname, row.timestamp


def get_linked_call_times(doctype: str, names: list[str]):
	"""The newest readable call log that links to each record through its `links` table."""
	rows = frappe.get_list(
		"CRM Call Log",
		filters=[["Dynamic Link", "link_doctype", "=", doctype], ["Dynamic Link", "link_name", "in", names]],
		fields=["`tabDynamic Link`.link_name as record", {"MAX": "creation", "as": "timestamp"}],
		group_by="`tabDynamic Link`.link_name",
		limit_page_length=len(names),
	)
	for row in rows:
		yield "call", row.record, row.timestamp
