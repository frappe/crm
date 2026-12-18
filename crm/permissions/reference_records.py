# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.query_builder.functions import IfNull
from pypika import Criterion

from crm.permissions.org_hierarchy import (
	_in_hierarchy,
	_team_mem_query,
	hierarchy_enabled,
	readable_records_query,
	sees_all_records,
)

RECORD_DOCTYPES = ("CRM Lead", "CRM Deal")
# Every sales user reads every call log on version 15.
OPEN_DOCTYPES = ("Contact", "CRM Organization", "CRM Call Log")


class ReferenceRecordScope:
	"""Who reads a record filed through `reference_doctype` and `reference_docname`.

	Filed under a lead or deal: those who can read it. Filed under a contact, an organization or
	a call log: every sales user. Filed under nothing or under any other doctype: its owner and,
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
			& row.reference_docname.isin(readable_records_query(self.user, doctype))
			for doctype in RECORD_DOCTYPES
		]
		rules.append(row.reference_doctype.isin(OPEN_DOCTYPES) & (IfNull(row.reference_docname, "") != ""))
		rules.append(is_outside(row, RECORD_DOCTYPES) & self.is_own(row, "owner"))
		return rules

	def is_own(self, row, field: str):
		"""The user or, with the sales hierarchy on, someone in their team holds `field`."""
		own = row[field] == self.user
		if hierarchy_enabled() and _in_hierarchy(self.user):
			own |= row[field].isin(_team_mem_query(self.user))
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
	"""One filed under nothing but made during a call is also read by every sales user, as the call is."""

	def get_rules(self, row) -> list:
		Link = frappe.qb.DocType("Dynamic Link").as_("_call_link")
		linked = (
			frappe.qb.from_(Link)
			.select(Link.link_name)
			.where((Link.parenttype == "CRM Call Log") & (Link.link_doctype == self.doctype))
		)
		return [*super().get_rules(row), is_unfiled(row) & row.name.isin(linked)]


class NoteScope(NoteOrTaskScope):
	doctype = "FCRM Note"

	def get_rules(self, row) -> list:
		Call = frappe.qb.DocType("CRM Call Log")
		calls = frappe.qb.from_(Call).select(Call.note).where(Call.note.isnotnull())
		return [*super().get_rules(row), is_unfiled(row) & row.name.isin(calls)]


class TaskScope(NoteOrTaskScope):
	"""The assignee and their managers also read the task."""

	doctype = "CRM Task"

	def get_rules(self, row) -> list:
		return [*super().get_rules(row), self.is_own(row, "assigned_to")]


SCOPES = {scope.doctype: scope for scope in (NoteScope, TaskScope)}


def is_unfiled(row):
	return (IfNull(row.reference_doctype, "") == "") | (IfNull(row.reference_docname, "") == "")


def is_outside(row, doctypes: tuple[str, ...]):
	"""Filed under none of `doctypes`."""
	return IfNull(row.reference_doctype, "").notin(doctypes) | (IfNull(row.reference_docname, "") == "")


def can_read_record(doctype: str | None, name: str | None, user: str) -> bool:
	"""False only for a lead or deal the user cannot read."""
	if doctype not in RECORD_DOCTYPES or not name or sees_all_records(user):
		return True
	record = frappe.qb.DocType(doctype)
	return bool(readable_records_query(user, doctype).where(record.name == name).limit(1).run())


def validate_reference(doc, method=None):
	"""A new or moved note or task goes only under a lead or deal the user can read.

	Runs as `validate`, after Frappe has set the links to the stored names, such as "CRM Deal" for "crm deal".
	"""
	if doc.flags.ignore_permissions:
		return
	if not (doc.has_value_changed("reference_doctype") or doc.has_value_changed("reference_docname")):
		return
	if not SCOPES[doc.doctype]().can_file_under(doc.reference_doctype, doc.reference_docname):
		throw_not_permitted(doc.reference_doctype, doc.reference_docname)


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
