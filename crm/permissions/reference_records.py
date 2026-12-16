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
RESTRICTED_DOCTYPES = (*RECORD_DOCTYPES, "CRM Call Log")
OPEN_DOCTYPES = ("Contact", "CRM Organization")
SALES_ROLES = ("Sales User", "Sales Manager")


class ReferenceRecordScope:
	"""Who reads a record filed through `reference_doctype` and `reference_docname`.

	Filed under a lead, deal or call log: those who can read it. Filed under a contact or an
	organization: every sales user. Filed under nothing or under any other doctype: its owner and,
	with the sales hierarchy on, the owner's managers. Lists and the check on one document use the
	same rules.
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
			& row.reference_docname.isin(readable_names_query(self.user, doctype))
			for doctype in RESTRICTED_DOCTYPES
		]
		rules.append(row.reference_doctype.isin(OPEN_DOCTYPES) & (IfNull(row.reference_docname, "") != ""))
		rules.append(is_outside(row, RESTRICTED_DOCTYPES) & self.is_own(row, "owner"))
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
	"""One filed under nothing but made during a call is also read by those who can read the call."""

	def get_rules(self, row) -> list:
		Link = frappe.qb.DocType("Dynamic Link").as_("_call_link")
		linked = (
			frappe.qb.from_(Link)
			.select(Link.link_name)
			.where(
				(Link.parenttype == "CRM Call Log")
				& (Link.link_doctype == self.doctype)
				& Link.parent.isin(readable_calls_query(self.user))
			)
		)
		return [*super().get_rules(row), is_unfiled(row) & row.name.isin(linked)]


class NoteScope(NoteOrTaskScope):
	doctype = "FCRM Note"

	def get_rules(self, row) -> list:
		calls = readable_calls_query(self.user, "note")
		return [*super().get_rules(row), is_unfiled(row) & row.name.isin(calls)]


class TaskScope(NoteOrTaskScope):
	"""The assignee and their managers also read the task."""

	doctype = "CRM Task"

	def get_rules(self, row) -> list:
		return [*super().get_rules(row), self.is_own(row, "assigned_to")]


class WhatsAppMessageScope(ReferenceRecordScope):
	"""A message filed under nothing is also read by those who can read a record its conversation is linked to.

	A message filed under a lead or deal follows only that lead or deal, even in a shared conversation.
	CRM scopes only its sales roles: another app's grant on WA Message stays that app's.
	"""

	doctype = "WA Message"

	@property
	def is_unrestricted(self) -> bool:
		return not has_sales_role(self.user) or super().is_unrestricted

	def get_rules(self, row) -> list:
		Link = frappe.qb.DocType("Dynamic Link").as_("_profile_link")
		readable_links = [
			(Link.link_doctype == doctype) & Link.link_name.isin(readable_records_query(self.user, doctype))
			for doctype in RECORD_DOCTYPES
		]
		readable_links.append(Link.link_doctype.isin(OPEN_DOCTYPES))
		profiles = (
			frappe.qb.from_(Link)
			.select(Link.parent)
			.where((Link.parenttype == "WA Profile") & Criterion.any(readable_links))
		)
		return [*super().get_rules(row), is_unfiled(row) & row["to"].isin(profiles)]


SCOPES = {scope.doctype: scope for scope in (NoteScope, TaskScope, WhatsAppMessageScope)}


def is_unfiled(row):
	return (IfNull(row.reference_doctype, "") == "") | (IfNull(row.reference_docname, "") == "")


def is_outside(row, doctypes: tuple[str, ...]):
	"""Filed under none of `doctypes`."""
	return IfNull(row.reference_doctype, "").notin(doctypes) | (IfNull(row.reference_docname, "") == "")


def readable_names_query(user: str, doctype: str):
	"""The names of the leads, deals or call logs the user can read, as a subquery."""
	if doctype == "CRM Call Log":
		return readable_calls_query(user)
	return readable_records_query(user, doctype)


def readable_calls_query(user: str, field: str = "name"):
	Call = frappe.qb.DocType("CRM Call Log")
	return frappe.qb.from_(Call).select(Call[field]).where(call_log_query_conditions(user))


def can_read_record(doctype: str | None, name: str | None, user: str) -> bool:
	"""False only for a lead, deal or call log the user cannot read."""
	if doctype not in RESTRICTED_DOCTYPES or not name or sees_all_records(user):
		return True
	record = frappe.qb.DocType(doctype)
	return bool(readable_names_query(user, doctype).where(record.name == name).limit(1).run())


def has_sales_role(user: str) -> bool:
	return any(role in SALES_ROLES for role in frappe.get_roles(user))


def validate_reference(doc, method=None):
	"""A new or moved note, task or message goes only under a lead, deal or call log the user can read.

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
