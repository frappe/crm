import frappe
from frappe import _
from frappe.desk.form.activity import parse_visible_types
from frappe.desk.form.assign_to import set_status
from frappe.model import no_value_fields, table_fields
from frappe.model.delete_doc import get_dynamic_linked_docs, get_linked_docs
from frappe.utils.data import cast, flt

from crm.api import connections as connections_api
from crm.api.generic_pages import check_doctype_opens
<<<<<<< HEAD:crm/api/record.py
from crm.api.linking_doctypes import get_linking_doctypes as get_doctypes_linking_to
from crm.api.timeline import apply_timeline_config

try:
	from frappe.desk.link_title import get_doc_link_titles
except ImportError:  # Frappe 15 and 16
	from frappe.desk.form.load import get_title_values_for_link_and_dynamic_link_fields

	get_doc_link_titles = None
from crm.fcrm.doctype.crm_fields_layout.crm_fields_layout import get_permlevel_access
=======
from crm.api.record import connections as connections_api
from crm.api.record import last_activity
from crm.api.record.assignment import check_can_assign
from crm.api.record.fields_layout import get_permlevel_access
from crm.api.record.timeline import apply_timeline_config, get_more_emails_from
>>>>>>> c17dbf3 (fix: record assignment improvements):crm/api/record/__init__.py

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
	such as a converted lead's on its deal, also has from_record {doctype, name}.
	Without visible_types, the rows the doctype's timeline config hides are left out
	(crm.api.timeline.get_timeline_config), such as views or SLA field changes on CRM Lead.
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
	return timeline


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


@frappe.whitelist(methods=["POST"])
def mark_as_seen(doctype: str, name: str | int) -> None:
	"""Mark a record as seen and viewed by the current user.

	doctype: the record's DocType.
	name: the record's name.
	"""
	doc = frappe.get_doc(doctype, name)
	doc.check_permission("read")
	doc.add_seen()
	doc.add_viewed()


@frappe.whitelist(methods=["GET"])
def get_link_titles(doctype: str, name: str | int) -> dict[str, str]:
	"""Return the titles of the records that a record's Link fields point to.

	Dynamic Link fields count too. Keys are "<doctype>::<name>", as in Frappe's _link_titles.
	Only linked doctypes with "Show Title in Link Fields" on are included, and only when
	the title is set.
	doctype: the record's DocType.
	name: the record's name.
	"""
	doc = frappe.get_doc(doctype, name)
	doc.check_permission("read")
	# as Frappe's form load does: a field the user cannot read sends no title
	doc.apply_fieldlevel_read_permissions()
	return get_record_link_titles(doc)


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


@frappe.whitelist(methods=["GET"])
def get_connections(doctype: str, name: str | int) -> list[dict]:
	"""Return the records that link to a record, grouped by doctype, newest first.

	doctype: the record's DocType.
	name: the record's name.

	Each group has `doctype`, `count` (at most 1000; `count_capped` is true when more link, and
	get_connection_count gives the exact number) and `records`, the newest 100, each with `name`,
	`title`, `modified` and `status`. Only doctypes with records the user can read are listed.
	"""
	frappe.get_doc(doctype, name).check_permission("read")
	return connections_api.get_connections(doctype, name)


@frappe.whitelist(methods=["GET"])
def get_connection_count(doctype: str, name: str | int, linking_doctype: str) -> int:
	"""Return how many records of one doctype link to a record, uncapped.

	doctype: the record's DocType.
	name: the record's name.
	linking_doctype: the DocType whose linked records to count, as in get_connections.
	"""
	frappe.get_doc(doctype, name).check_permission("read")
	return connections_api.get_connection_count(doctype, name, linking_doctype)


@frappe.whitelist(methods=["GET"])
def get_linking_doctypes(doctype: str, name: str | int) -> list[dict]:
	"""Return the doctypes whose new records the user can link to a record.

	doctype: the record's DocType.
	name: the record's name.

	Each entry has `doctype` and `fieldname`, the link; a Dynamic Link adds `doctype_fieldname`,
	and a link in a child table row adds `table_fieldname`, the table.
	"""
	frappe.get_doc(doctype, name).check_permission("read")
	return get_doctypes_linking_to(doctype)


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


def get_record_link_titles(doc) -> dict[str, str]:
	"""Titles of the records `doc`'s own Link and Dynamic Link fields point to, child rows left out."""
	if get_doc_link_titles:
		titles = get_doc_link_titles(doc, with_children=False)
	else:
		titles = get_title_values_for_link_and_dynamic_link_fields(doc)
	return {key: title for key, title in titles.items() if title}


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
			title = f"Call from {data.get('from')} to {data.get('to')}"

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
