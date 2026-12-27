import frappe
from frappe import _
from frappe.desk.form.activity import parse_visible_types
from frappe.desk.form.assign_to import set_status
from frappe.model import no_value_fields, table_fields
from frappe.model.delete_doc import get_dynamic_linked_docs, get_linked_docs
from frappe.utils.data import cast, cint, flt

from crm.api.generic_pages import check_doctype_opens
from crm.api.record import connections as connections_api
from crm.api.record import last_activity
from crm.api.record.assignment import check_can_assign
from crm.api.record.fields_layout import get_permlevel_access
from crm.api.record.timeline import apply_timeline_config, get_more_emails_from

TIMELINE_METHOD = "frappe.desk.form.activity.get_activity_timeline"
# frappe/frappe#48519: Frappe's timeline calls the controller's get_additional_activities itself;
# drop CRM's call once every supported Frappe version has it
FRAPPE_ADDS_CONTROLLER_ACTIVITIES = hasattr(frappe.desk.form.activity, "get_controller_activities")
NUMBER_FIELDTYPES = ("Check", "Currency", "Duration", "Float", "Int", "Long Int", "Percent", "Rating")


@frappe.whitelist(methods=["GET"])
def get_assignees(doctype: str, name: str | int) -> list[str]:
	"""Return the users assigned to a record.

	doctype: the record's DocType.
	name: the record's name.
	"""
	frappe.get_doc(doctype, name).check_permission("read")
	return get_open_assignees(doctype, name)


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_activities(
	doctype: str,
	name: str | int,
	visible_types: list[str | dict[str, list[str]]] | None = None,
) -> dict:
	"""Return a record's timeline: Frappe's, plus the rows its doctype adds.

	The response is frappe.desk.form.activity.get_activity_timeline's; more emails and
	milestones load through Frappe's get_more_email_activities and get_more_milestone_activities.
	A doctype adds rows by defining get_additional_activities(self) on its controller; each row
	has type, key, timestamp, author and data, like Frappe's. A row shown from another record,
	such as a converted lead's on its deal, also has from_record {doctype, name}; such a record
	lends its latest 20 emails, and more_emails_from lists each one with older emails: load them
	with get_more_email_activities on that record, start = the emails it lent so far.
	Without visible_types, the rows the doctype's timeline config hides are left out
	(crm.api.record.timeline.get_timeline_config), such as views or SLA field changes on CRM Lead.
	doctype: the record's DocType.
	name: the record's name.
	visible_types: activity types to load, such as ["email", {"version": ["status"]}]; default all but the hidden ones.
	"""
	check_doctype_opens(doctype)
	# an app's override of Frappe's timeline applies here too
	timeline = frappe.call(  # nosemgrep
		frappe.override_whitelisted_method(TIMELINE_METHOD),
		doctype=doctype,
		name=name,
		visible_types=visible_types,
	)
	if rows := get_controller_activities(doctype, name, timeline["activities"], visible_types):
		timeline["activities"] = sorted(
			timeline["activities"] + rows, key=lambda row: (row.get("timestamp") or "", row["key"])
		)
	if parse_visible_types(visible_types)[0] is None:
		timeline["activities"] = apply_timeline_config(doctype, timeline["activities"])
	timeline["more_emails_from"] = get_more_emails_from(timeline["activities"])
	return timeline


# POST too: a list of names does not fit a query string
@frappe.whitelist(methods=["GET", "POST"])
@frappe.read_only()
def get_last_activity(
	doctype: str, names: list[str | int], limit: int = last_activity.MAX_NAMES
) -> list[dict]:
	"""Return when each record last had activity, to find stale or idle records.

	A record's last activity is its newest email, comment, attachment, note, task, call, WhatsApp
	message or saved field change (any field, also ones its timeline hides), else its creation.
	A deal does not count its source lead's activity. Use it for "no activity since" questions:
	read the records with read_records, then pass their names.
	Returns one row per record the user can read, stalest first: `name`, `last_activity`
	(datetime) and `type`: email, comment, attachment_log, note, task, call, whatsapp, version
	(a field change) or log (created). Names the user cannot read are left out.
	doctype: the records' DocType, such as "CRM Deal".
	names: the records' names, at most 50.
	limit: rows to return, 1 to 50; default 50.
	"""
	check_doctype_opens(doctype)
	if len(names) > last_activity.MAX_NAMES:
		frappe.throw(_("Pass at most {0} names; call again for the rest").format(last_activity.MAX_NAMES))
	limit = max(1, min(cint(limit), last_activity.MAX_NAMES))
	return last_activity.get_last_activities(doctype, names, limit) if names else []


@frappe.whitelist(methods=["POST"])
def update_record(doctype: str, name: str | int, values: dict, original: dict) -> str:
	"""Save values on a record unless a field they change was saved since it was read.

	Returns the record's new `modified`. Raises frappe.TimestampMismatchError when a field in
	`values` no longer holds its `original` value. Changes to other fields, such as the
	`modified` a new comment or email sets, do not refuse the save.
	doctype: the record's DocType.
	name: the record's name.
	values: the fields to change, by fieldname; standard, read-only and unknown fields are refused.
	original: each field in `values` as the caller read it, by fieldname.
	"""
	check_doctype_opens(doctype)
	check_fields_are_writable(doctype, values)
	if missing := sorted(set(values) - set(original)):
		frappe.throw(_("Send the value you read for each field you change: {0}").format(", ".join(missing)))
	doc = frappe.get_doc(doctype, name, for_update=True)
	# before the comparison, whose answer would tell the saved values
	doc.check_permission("write")
	if changed := get_fields_changed_since(doc, original, values):
		frappe.throw(
			_("These fields changed after you opened the record: {0}").format(", ".join(changed)),
			frappe.TimestampMismatchError,
		)
	doc.update(values)
	doc.save()
	return doc.modified


def get_fields_changed_since(doc, original: dict, fieldnames) -> list[str]:
	"""The fields among `fieldnames` whose saved value is no longer the one in `original`."""
	return [
		fieldname
		for fieldname in fieldnames
		if not is_same_value(doc.meta.get_field(fieldname), doc.get(fieldname), original.get(fieldname))
	]


def is_same_value(field, saved, read) -> bool:
	if field.fieldtype in table_fields:
		row_fields = [
			df for df in frappe.get_meta(field.options).fields if df.fieldtype not in no_value_fields
		]
		return get_row_values(row_fields, saved) == get_row_values(row_fields, read)
	return normalize_value(field.fieldtype, saved) == normalize_value(field.fieldtype, read)


def get_row_values(row_fields, rows) -> list[dict]:
	"""Each row's own values, without stamps such as `modified` that every save of the parent sets."""
	return [
		{df.fieldname: normalize_value(df.fieldtype, row.get(df.fieldname)) for df in row_fields}
		for row in rows or []
	]


def normalize_value(fieldtype: str, value):
	"""A value as Frappe stores it, so a value sent as JSON compares with a saved one."""
	if fieldtype in NUMBER_FIELDTYPES:
		return flt(value)
	if value in (None, ""):
		return None
	if fieldtype in ("Date", "Datetime", "Time"):
		return cast(fieldtype, value)
	return value


@frappe.whitelist(methods=["POST"])
def remove_assignees(doctype: str, name: str | int, assignees: list[str]) -> None:
	"""Remove users from a record's assignees.

	doctype: the record's DocType.
	name: the record's name.
	assignees: the users to remove.
	"""
	check_can_assign(doctype, name)
	for assignee in assignees:
		set_status(doctype, name, todo=None, assign_to=assignee, status="Cancelled")


@frappe.whitelist(methods=["GET"])
def get_linked_records(doctype: str, name: str | int) -> list[dict]:
	"""Return the records that link to a record and that the user can read.

	doctype: the record's DocType.
	name: the record's name.
	"""
	try:
		doc = frappe.get_doc(doctype, name)
	except frappe.DoesNotExistError:
		return []

	doc.check_permission("read")
	linked = get_linked_docs_data(doc)
	readable = get_readable_links(linked)
	return [d for d in linked if (d["reference_doctype"], str(d["reference_docname"])) in readable]


def get_readable_links(linked: list[dict]) -> set[tuple[str, str]]:
	"""The (doctype, name) of the linked records the user can read, with one query per doctype."""
	names_by_doctype = {}
	for d in linked:
		names_by_doctype.setdefault(d["reference_doctype"], []).append(d["reference_docname"])

	readable = set()
	for doctype, names in names_by_doctype.items():
		if not frappe.has_permission(doctype, "read"):
			continue
		permitted = frappe.get_list(
			doctype, filters={"name": ["in", names]}, pluck="name", limit_page_length=0
		)
		readable.update((doctype, str(name)) for name in permitted)
	return readable


@frappe.whitelist(methods=["GET"])
def get_connections(doctype: str, name: str | int) -> list[dict]:
	"""Return the records that link to a record, grouped by doctype, newest first.

	doctype: the record's DocType.
	name: the record's name.

	Each group has `doctype`, `count` (at most 1000; `count_capped` is true when more link, and
	crm.api.record.ui.get_connection_count gives the exact number) and `records`, the newest 100,
	each with `name`, `title`, `modified` and `status`. Only doctypes with records the user can
	read are listed.
	"""
	frappe.get_doc(doctype, name).check_permission("read")
	return connections_api.get_connections(doctype, name)


@frappe.whitelist(methods=["POST"])
def unlink_records(records: list[dict], remove_contact: bool = False, delete: bool = False) -> list[dict]:
	"""Unlink each record from its parent, delete it if asked, and return those done.

	records: the records to unlink, each a dict with "doctype" and "docname".
	remove_contact: clear the records' contact instead of their reference.
	delete: also delete each record after it is unlinked.
	"""
	# crm.api.whatsapp imports this module at load time
	from crm.api.whatsapp import WhatsAppRecipientChangeError

	unlinked = []
	for item in records:
		if not item.get("doctype") or not item.get("docname"):
			continue

		if not frappe.has_permission(item["doctype"], "write", item["docname"]):
			continue

		remove_link = remove_contact_link if remove_contact else remove_doc_link
		try:
			is_unlinked = remove_link(item["doctype"], item["docname"])
			if delete:
				frappe.delete_doc(item["doctype"], item["docname"])
		except WhatsAppRecipientChangeError:
			raise
		except (frappe.DoesNotExistError, frappe.ValidationError):
			continue

		if is_unlinked or delete:
			unlinked.append({"doctype": item["doctype"], "docname": item["docname"]})

	return unlinked


@frappe.whitelist(methods=["POST"])
def delete_records(doctype: str, names: list[str | int], delete_linked: bool = False) -> None:
	"""Delete records and unlink, or delete, the records that link to them.

	More than 10 records are deleted in a background job.
	doctype: the records' DocType.
	names: the names of the records to delete.
	delete_linked: delete the linked records instead of unlinking them.
	"""
	from frappe.desk.reportview import delete_bulk

	if not doctype:
		frappe.throw(_("Doctype is required"))

	if not names:
		frappe.throw(_("Names are required"))

	for name in names:
		if frappe.db.exists(doctype, name):
			frappe.get_doc(doctype, name).check_permission("delete")

	for name in names:
		unlink_records_linked_to(doctype, name, delete_linked)

	if len(names) > 10:
		frappe.enqueue("frappe.desk.reportview.delete_bulk", doctype=doctype, items=names)
	else:
		delete_bulk(doctype, names)


@frappe.whitelist(methods=["POST"])
def delete_attachment(doctype: str, name: str | int, file_url: str) -> None:
	"""Delete a file attached to a record.

	Needs write on the record. Does nothing when no such file is attached to it.
	doctype: the record's DocType.
	name: the record's name.
	file_url: the file's file_url, such as /private/files/quote.pdf.
	"""
	if not frappe.has_permission(doctype, doc=name, ptype="write"):
		frappe.throw(_("You don't have permission to delete this attachment"), frappe.PermissionError)

	file_name = frappe.db.get_value(
		"File",
		{"file_url": file_url, "attached_to_doctype": doctype, "attached_to_name": name},
		"name",
	)
	if file_name:
		frappe.delete_doc("File", file_name)


def get_controller_activities(doctype, name, activities: list[dict], visible_types) -> list[dict]:
	"""The controller's extra timeline rows that Frappe did not return and the caller asked for."""
	if FRAPPE_ADDS_CONTROLLER_ACTIVITIES:
		return []
	doc = frappe.get_doc(doctype, name)
	if not hasattr(doc, "get_additional_activities"):
		return []
	# an app's override of Frappe's timeline may return some of the rows already
	known_keys = {row["key"] for row in activities}
	visible, _ = parse_visible_types(visible_types)
	return [
		row
		for row in doc.get_additional_activities()
		if row["key"] not in known_keys and (visible is None or row["type"] in visible)
	]


def check_fields_are_writable(doctype: str, fieldnames) -> None:
	"""Refuse anything but fields the user may edit, such as `name` or `__islocal`."""
	meta = frappe.get_meta(doctype)
	write_levels = get_permlevel_access("write", doctype)
	refused = sorted(
		fieldname
		for fieldname in fieldnames
		if not (field := meta.get_field(fieldname)) or field.read_only or field.permlevel not in write_levels
	)
	if refused:
		frappe.throw(_("Cannot edit these fields of {0}: {1}").format(_(doctype), ", ".join(refused)))


def unlink_records_linked_to(doctype, name, delete_linked):
	try:
		if not frappe.db.exists(doctype, name):
			frappe.log_error(f"Document {doctype} {name} does not exist", "Bulk Delete Error")
			return

		for linked_doc in get_linked_docs_data(frappe.get_doc(doctype, name)):
			unlink_records(
				[{"doctype": linked_doc["reference_doctype"], "docname": linked_doc["reference_docname"]}],
				remove_contact=doctype == "Contact",
				delete=delete_linked,
			)
	except Exception as e:
		frappe.log_error(f"Error processing linked docs for {doctype} {name}: {e!s}", "Bulk Delete Error")


def get_open_assignees(doctype, name, default_assigned_to=None):
	assigned_users = frappe.get_all(
		"ToDo",
		fields=["allocated_to"],
		filters={
			"reference_type": doctype,
			"reference_name": name,
			"status": ("not in", ("Closed", "Cancelled")),
		},
		pluck="allocated_to",
	)

	users = list(set(assigned_users))
	if not users and default_assigned_to:
		users = [default_assigned_to]
	return users


def get_linked_docs_data(doc):
	linked_docs = get_linked_docs(doc)
	dynamic_linked_docs = get_dynamic_linked_docs(doc)

	linked_docs.extend(dynamic_linked_docs)
	linked_docs = list({doc["reference_docname"]: doc for doc in linked_docs}.values())

	docs_data = []
	for doc in linked_docs:
		if not doc.get("reference_doctype") or not doc.get("reference_docname"):
			continue

		try:
			data = frappe.get_doc(doc["reference_doctype"], doc["reference_docname"])
		except (frappe.DoesNotExistError, frappe.ValidationError):
			continue

		title = data.get(data.meta.get_title_field())
		if data.doctype == "CRM Call Log":
			title = connections_api.get_call_title(data)

		if data.doctype == "CRM Deal":
			title = data.get("organization")

		if data.doctype == "CRM Notification":
			title = data.get("message")

		docs_data.append(
			{
				"doc": data.doctype,
				"title": title or data.get("name"),
				"reference_docname": doc["reference_docname"],
				"reference_doctype": doc["reference_doctype"],
				"modified": data.get("modified"),
				"status": data.get("status"),
			}
		)
	return docs_data


def remove_doc_link(doctype, docname):
	if not doctype or not docname:
		return False

	try:
		linked_doc_data = frappe.get_doc(doctype, docname)
		if doctype == "CRM Notification":
			delete_notification_type = {
				"notification_type_doctype": "",
				"notification_type_doc": "",
			}
			delete_references = {
				"reference_doctype": "",
				"reference_name": "",
			}

			if linked_doc_data.get("notification_type_doctype") == linked_doc_data.get("reference_doctype"):
				delete_references.update(delete_notification_type)

			linked_doc_data.update(delete_references)
		else:
			linked_doc_data.update(
				{
					"reference_doctype": "",
					"reference_docname": "",
				}
			)
		linked_doc_data.save(ignore_permissions=True)
		return True
	except (frappe.DoesNotExistError, frappe.ValidationError):
		return False


def remove_contact_link(doctype, docname):
	# crm.api.whatsapp imports this module at load time
	from crm.api.whatsapp import WhatsAppRecipientChangeError

	if not doctype or not docname:
		return False

	try:
		linked_doc_data = frappe.get_doc(doctype, docname)
		linked_doc_data.update(
			{
				"contact": None,
				"contacts": [],
			}
		)
		linked_doc_data.save(ignore_permissions=True)
		return True
	except WhatsAppRecipientChangeError:
		raise
	except (frappe.DoesNotExistError, frappe.ValidationError):
		return False
