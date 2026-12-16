# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.query_builder.functions import IfNull
from pypika import Criterion

from crm.permissions.org_hierarchy import (
	_in_hierarchy,
	call_log_query_conditions,
	hierarchy_enabled,
	readable_records_query,
	sees_all_records,
	team_members_query,
)

RECORD_DOCTYPES = ("CRM Lead", "CRM Deal")
SALES_ROLES = ("Sales User", "Sales Manager")


class ReferenceRecordScope:
	"""Who reads a record filed under a lead or deal through `reference_doctype` and `reference_docname`.

	A record filed under a lead or deal follows that lead's or deal's read rules. A record filed under
	nothing is read by its owner and, with the sales hierarchy on, the owner's managers.
	"""

	doctype: str

	def __init__(self, user: str | None = None):
		self.user = user or frappe.session.user
		self.table = frappe.qb.DocType(self.doctype)

	@property
	def is_unrestricted(self) -> bool:
		return sees_all_records(self.user)

	def get_query_conditions(self):
		# An OR of subqueries: on 100,000 rows MariaDB runs it faster than one UNION subquery.
		return Criterion.any(self.get_rules(self.table))

	def get_query_conditions_sql(self) -> str:
		if self.is_unrestricted:
			return ""
		return self.get_query_conditions().get_sql(
			with_namespace=True, quote_char="`", secondary_quote_char="'"
		)

	def get_rules(self, row) -> list:
		rules = [
			(row.reference_doctype == doctype)
			& row.reference_docname.isin(readable_records_query(self.user, doctype))
			for doctype in RECORD_DOCTYPES
		]
		rules.append(is_unfiled(row) & self.is_own(row, "owner"))
		return rules

	def is_own(self, row, field: str):
		"""The user or, with the sales hierarchy on, someone in their team holds `field`."""
		own = row[field] == self.user
		if hierarchy_enabled() and _in_hierarchy(self.user):
			own |= row[field].isin(team_members_query(self.user))
		return own

	def has_permission(self, doc, ptype: str) -> bool:
		if self.is_unrestricted or ptype == "create" or doc.is_new():
			return True
		table = self.table
		query = frappe.qb.from_(table).select(table.name).where(table.name == doc.name)
		return bool(query.where(self.get_query_conditions()).limit(1).run())

	def can_file_under(self, doctype: str | None, name: str | None) -> bool:
		return self.is_unrestricted or can_read_record(doctype, name, self.user)


class NoteOrTaskScope(ReferenceRecordScope):
	"""Notes and tasks on other records, such as a contact, stay readable to every sales user.

	One filed under nothing but made during a call is also read by those who can read the call.
	"""

	def get_rules(self, row) -> list:
		Link = frappe.qb.DocType("Dynamic Link").as_("_call_link")
		linked = (
			frappe.qb.from_(Link)
			.select(Link.link_name)
			.where(
				(Link.parenttype == "CRM Call Log")
				& (Link.link_doctype == self.doctype)
				& Link.parent.isin(self.readable_calls_query())
			)
		)
		return [*super().get_rules(row), is_filed_elsewhere(row), is_unfiled(row) & row.name.isin(linked)]

	def readable_calls_query(self, field: str = "name"):
		Call = frappe.qb.DocType("CRM Call Log")
		return frappe.qb.from_(Call).select(Call[field]).where(call_log_query_conditions(self.user))


class NoteScope(NoteOrTaskScope):
	doctype = "FCRM Note"

	def get_rules(self, row) -> list:
		return [*super().get_rules(row), is_unfiled(row) & row.name.isin(self.readable_calls_query("note"))]


class TaskScope(NoteOrTaskScope):
	"""The assignee and their managers also read the task."""

	doctype = "CRM Task"

	def get_rules(self, row) -> list:
		return [*super().get_rules(row), self.is_own(row, "assigned_to")]


class WhatsAppMessageScope(ReferenceRecordScope):
	"""A lead or deal also shows the messages of the conversations linked to it that are filed under no lead or deal.

	A message filed under a lead or deal follows only that lead or deal, even in a shared conversation.
	In lists, a message filed under another record is its owner's. CRM scopes only its sales roles:
	another app's grant on WA Message stays that app's.
	"""

	doctype = "WA Message"

	@property
	def is_unrestricted(self) -> bool:
		return not has_sales_role(self.user) or super().is_unrestricted

	def get_rules(self, row) -> list:
		Link = frappe.qb.DocType("Dynamic Link").as_("_profile_link")
		rules = [*super().get_rules(row), is_filed_elsewhere(row) & self.is_own(row, "owner")]
		for doctype in RECORD_DOCTYPES:
			profiles = (
				frappe.qb.from_(Link)
				.select(Link.parent)
				.where(
					(Link.parenttype == "WA Profile")
					& (Link.link_doctype == doctype)
					& Link.link_name.isin(readable_records_query(self.user, doctype))
				)
			)
			rules.append(is_outside_records(row) & row["to"].isin(profiles))
		return rules

	def has_permission(self, doc, ptype: str) -> bool:
		if super().has_permission(doc, ptype):
			return True
		return ptype in ("read", "select") and self.is_in_a_readable_conversation(doc)

	def is_in_a_readable_conversation(self, doc) -> bool:
		"""A message the whatsapp app's get_messages shows on some record the user can read, so they can react and reply.

		That is a message filed under a document the user can read, or, filed under nothing, one in a
		conversation linked to a record the user can read.
		"""
		if doc.reference_doctype and doc.reference_docname:
			if frappe.db.exists(doc.reference_doctype, doc.reference_docname):
				return can_read_document(doc.reference_doctype, doc.reference_docname, self.user)
		links = frappe.get_all(
			"Dynamic Link",
			filters={"parenttype": "WA Profile", "parent": doc.to},
			fields=["link_doctype", "link_name"],
		)
		return any(can_read_document(link.link_doctype, link.link_name, self.user) for link in links)


SCOPES = {scope.doctype: scope for scope in (NoteScope, TaskScope, WhatsAppMessageScope)}


def is_unfiled(row):
	return (IfNull(row.reference_doctype, "") == "") | (IfNull(row.reference_docname, "") == "")


def is_outside_records(row):
	"""Filed under no lead or deal."""
	return IfNull(row.reference_doctype, "").notin(RECORD_DOCTYPES) | (
		IfNull(row.reference_docname, "") == ""
	)


def is_filed_elsewhere(row):
	return row.reference_doctype.notin(RECORD_DOCTYPES) & (IfNull(row.reference_docname, "") != "")


def can_read_record(doctype: str | None, name: str | None, user: str) -> bool:
	"""False only for a lead or deal the hierarchy rules hide from the user."""
	if doctype not in RECORD_DOCTYPES or not name or sees_all_records(user):
		return True
	record = frappe.qb.DocType(doctype)
	return bool(readable_records_query(user, doctype).where(record.name == name).limit(1).run())


def can_read_document(doctype: str, name: str, user: str) -> bool:
	if doctype in RECORD_DOCTYPES:
		return can_read_record(doctype, name, user)
	return frappe.db.exists(doctype, name) and bool(frappe.has_permission(doctype, "read", name, user=user))


def has_sales_role(user: str) -> bool:
	return any(role in SALES_ROLES for role in frappe.get_roles(user))


def validate_reference(doc, method=None):
	"""A new or moved note, task or message goes only under a lead or deal the user can read.

	Runs as `validate`, after Frappe has set the links to the stored names, such as "CRM Deal" for "crm deal".
	"""
	if doc.flags.ignore_permissions:
		return
	if not (doc.has_value_changed("reference_doctype") or doc.has_value_changed("reference_docname")):
		return
	if not SCOPES[doc.doctype]().can_file_under(doc.reference_doctype, doc.reference_docname):
		throw_not_permitted(doc.reference_doctype, doc.reference_docname)


def validate_profile_links(doc, method=None):
	"""A lead or deal shows every message of a conversation linked to it, so a user links only those they can read."""
	if doc.flags.ignore_permissions:
		return
	before = doc.get_doc_before_save()
	linked = {(link.link_doctype, link.link_name) for link in (before.links if before else [])}
	for link in doc.links:
		if (link.link_doctype, link.link_name) in linked:
			continue
		if not can_read_record(link.link_doctype, link.link_name, frappe.session.user):
			throw_not_permitted(link.link_doctype, link.link_name)


def throw_not_permitted(doctype: str, name: str):
	frappe.throw(
		_("You cannot link to {0} {1}, which you cannot open.").format(_(doctype), name),
		frappe.PermissionError,
	)


def get_note_permission_query_conditions(user=None):
	return NoteScope(user).get_query_conditions_sql()


def has_note_permission(doc, ptype, user):
	return NoteScope(user).has_permission(doc, ptype)


def get_task_permission_query_conditions(user=None):
	return TaskScope(user).get_query_conditions_sql()


def has_task_permission(doc, ptype, user):
	return TaskScope(user).has_permission(doc, ptype)


def get_whatsapp_message_permission_query_conditions(user=None):
	return WhatsAppMessageScope(user).get_query_conditions_sql()


def has_whatsapp_message_permission(doc, ptype, user):
	return WhatsAppMessageScope(user).has_permission(doc, ptype)
