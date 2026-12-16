# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe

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

	A record filed under a lead or deal follows that lead's or deal's read rules. Any other record is read
	by its owner and, with the sales hierarchy on, the owner's managers.
	"""

	doctype: str

	def __init__(self, user: str | None = None):
		self.user = user or frappe.session.user
		self.table = frappe.qb.DocType(self.doctype)

	@property
	def is_unrestricted(self) -> bool:
		return sees_all_records(self.user)

	def get_query_conditions(self):
		table = self.table
		unfiled = (
			table.reference_doctype.isnull()
			| table.reference_doctype.notin(RECORD_DOCTYPES)
			| table.reference_docname.isnull()
		)
		conditions = unfiled & self.is_own("owner")
		for doctype in RECORD_DOCTYPES:
			conditions |= (table.reference_doctype == doctype) & table.reference_docname.isin(
				readable_records_query(self.user, doctype)
			)
		for condition in self.get_other_conditions():
			conditions |= condition
		return conditions

	def get_other_conditions(self) -> list:
		return []

	def is_own(self, field: str):
		"""The user or, with the sales hierarchy on, someone in their team holds `field`."""
		own = self.table[field] == self.user
		if hierarchy_enabled() and _in_hierarchy(self.user):
			own |= self.table[field].isin(team_members_query(self.user))
		return own

	def get_query_conditions_sql(self) -> str:
		if self.is_unrestricted:
			return ""
		return self.get_query_conditions().get_sql(
			with_namespace=True, quote_char="`", secondary_quote_char="'"
		)

	def has_permission(self, doc, ptype: str) -> bool:
		if self.is_unrestricted:
			return True
		if ptype != "create" and not doc.is_new() and not self.matches(doc.name):
			return False
		return ptype not in ("create", "write") or self.can_file_under(doc)

	def matches(self, name) -> bool:
		table = self.table
		query = frappe.qb.from_(table).select(table.name).where(table.name == name)
		return bool(query.where(self.get_query_conditions()).limit(1).run())

	def can_file_under(self, doc) -> bool:
		"""A new or moved record goes only under a lead or deal the user can read."""
		doctype, name = doc.reference_doctype, doc.reference_docname
		if doctype not in RECORD_DOCTYPES or not name:
			return True
		if not doc.is_new():
			stored = frappe.db.get_value(self.doctype, doc.name, ["reference_doctype", "reference_docname"])
			if tuple(stored or ()) == (doctype, name):
				return True
		record = frappe.qb.DocType(doctype)
		return bool(readable_records_query(self.user, doctype).where(record.name == name).limit(1).run())


class CallLinkedScope(ReferenceRecordScope):
	"""Notes and tasks made during a call are also read by those who can read the call."""

	def get_other_conditions(self) -> list:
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
		return [self.table.name.isin(linked)]

	def readable_calls_query(self, field: str = "name"):
		Call = frappe.qb.DocType("CRM Call Log")
		return frappe.qb.from_(Call).select(Call[field]).where(call_log_query_conditions(self.user))


class NoteScope(CallLinkedScope):
	doctype = "FCRM Note"

	def get_other_conditions(self) -> list:
		return [*super().get_other_conditions(), self.table.name.isin(self.readable_calls_query("note"))]


class TaskScope(CallLinkedScope):
	"""The assignee and their managers also read the task."""

	doctype = "CRM Task"

	def get_other_conditions(self) -> list:
		return [*super().get_other_conditions(), self.is_own("assigned_to")]


class WhatsAppMessageScope(ReferenceRecordScope):
	"""A lead or deal shows every message of the conversations linked to it, so those messages follow it too.

	CRM scopes only its sales roles: another app's grant on WA Message stays that app's.
	"""

	doctype = "WA Message"

	@property
	def is_unrestricted(self) -> bool:
		roles = frappe.get_roles(self.user)
		return not any(role in roles for role in SALES_ROLES) or super().is_unrestricted

	def get_other_conditions(self) -> list:
		Link = frappe.qb.DocType("Dynamic Link").as_("_profile_link")
		conditions = []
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
			conditions.append(self.table["to"].isin(profiles))
		return conditions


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
