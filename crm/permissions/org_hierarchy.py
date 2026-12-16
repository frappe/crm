# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe.utils.caching import request_cache

_OWNER_FIELD = {
	"CRM Lead": "lead_owner",
	"CRM Deal": "deal_owner",
}


def hierarchy_enabled() -> bool:
	return bool(frappe.db.get_single_value("FCRM Settings", "enable_sales_hierarchy"))


def permission_query_conditions(user: str | None, doctype: str):
	if not user:
		user = frappe.session.user

	if user == "Administrator":
		return ""

	roles = frappe.get_roles(user)
	if "System Manager" in roles:
		return ""

	in_tree = hierarchy_enabled() and _in_hierarchy(user)

	# Sales Manager outside the tree retains the default ie sees everything
	if "Sales Manager" in roles and not in_tree:
		return ""

	owner_field = _OWNER_FIELD[doctype]
	DT = frappe.qb.DocType(doctype)
	Todo = frappe.qb.DocType("ToDo").as_("_todo")

	if in_tree:
		# Owner is the user themselves or any member of their subtree
		q1 = (DT[owner_field] == user) | DT[owner_field].isin(team_members_query(user))
		# Assigned to the user or any member of their subtree by ToDo
		q2 = DT.name.isin(
			frappe.qb.from_(Todo)
			.select(Todo.reference_name)
			.where(
				(Todo.reference_type == doctype)
				& (Todo.status != "Cancelled")
				& ((Todo.allocated_to == user) | (Todo.allocated_to.isin(team_members_query(user))))
			)
		)
		return q1 | q2

	# Sales User default: own records and records directly assigned to them
	q1 = DT[owner_field] == user
	q2 = DT.name.isin(
		frappe.qb.from_(Todo)
		.select(Todo.reference_name)
		.where((Todo.reference_type == doctype) & (Todo.status != "Cancelled") & (Todo.allocated_to == user))
	)
	return q1 | q2


def get_lead_permission_query_conditions(user=None):
	cond = permission_query_conditions(user, "CRM Lead")
	return cond.get_sql(with_namespace=True, quote_char="`", secondary_quote_char="'") if cond else ""


def get_deal_permission_query_conditions(user=None):
	cond = permission_query_conditions(user, "CRM Deal")
	return cond.get_sql(with_namespace=True, quote_char="`", secondary_quote_char="'") if cond else ""


def _has_permission(doc, ptype, user, doctype: str) -> bool | None:
	if not user:
		user = frappe.session.user

	if user == "Administrator":
		return True

	roles = frappe.get_roles(user)
	if "System Manager" in roles:
		return True

	if ptype == "create" or not doc.name:
		return True

	in_tree = hierarchy_enabled() and _in_hierarchy(user)
	if "Sales Manager" in roles and not in_tree:
		return True

	conditions = permission_query_conditions(user, doctype)
	DT = frappe.qb.DocType(doctype)
	return bool(
		frappe.qb.from_(DT).select(DT.name).where(DT.name == doc.name).where(conditions).limit(1).run()
	)


def has_lead_permission(doc, ptype, user):
	return _has_permission(doc, ptype, user, "CRM Lead")


def has_deal_permission(doc, ptype, user):
	return _has_permission(doc, ptype, user, "CRM Deal")


def _in_hierarchy(user: str) -> bool:
	return bool(frappe.db.exists("CRM Sales Hierarchy", {"user": user}))


def team_members_query(user: str):
	Mgr = frappe.qb.DocType("CRM Sales Hierarchy").as_("_sqmgr")
	Member = frappe.qb.DocType("CRM Sales Hierarchy").as_("_sqmem")
	return (
		frappe.qb.from_(Mgr)
		.join(Member)
		.on((Member.lft >= Mgr.lft) & (Member.lft <= Mgr.rgt))
		.select(Member.user)
		.where(Mgr.user == user)
	)


def sees_all_records(user: str) -> bool:
	"""True when the hierarchy rules hide no lead or deal from the user."""
	if user == "Administrator":
		return True

	roles = frappe.get_roles(user)
	if "System Manager" in roles:
		return True

	return "Sales Manager" in roles and not (hierarchy_enabled() and _in_hierarchy(user))


def readable_records_query(user: str, doctype: str):
	"""The names of the leads or deals the user can read, as a subquery."""
	DT = frappe.qb.DocType(doctype)
	return frappe.qb.from_(DT).select(DT.name).where(permission_query_conditions(user, doctype))


def call_log_query_conditions(user: str | None = None):
	"""Caller, receiver, their managers, and anyone who can read the linked lead or deal."""
	if not user:
		user = frappe.session.user

	if sees_all_records(user):
		return ""

	Call = frappe.qb.DocType("CRM Call Log")
	Link = frappe.qb.DocType("Dynamic Link").as_("_link")

	people = (Call.caller == user) | (Call.receiver == user)
	if hierarchy_enabled() and _in_hierarchy(user):
		people |= Call.caller.isin(team_members_query(user)) | Call.receiver.isin(team_members_query(user))

	conditions = people
	for doctype in _OWNER_FIELD:
		readable = readable_records_query(user, doctype)
		# manual logs set the reference, telephony integrations add links
		conditions |= (Call.reference_doctype == doctype) & Call.reference_docname.isin(readable)
		conditions |= Call.name.isin(
			frappe.qb.from_(Link)
			.select(Link.parent)
			.where(
				(Link.parenttype == "CRM Call Log")
				& (Link.link_doctype == doctype)
				& Link.link_name.isin(readable)
			)
		)
	return conditions


def get_call_log_permission_query_conditions(user=None):
	cond = call_log_query_conditions(user)
	return cond.get_sql(with_namespace=True, quote_char="`", secondary_quote_char="'") if cond else ""


def has_call_log_permission(doc, ptype, user):
	if ptype == "create" or not doc.name:
		return True

	conditions = call_log_query_conditions(user)
	if not conditions:
		return True

	Call = frappe.qb.DocType("CRM Call Log")
	return bool(
		frappe.qb.from_(Call).select(Call.name).where(Call.name == doc.name).where(conditions).limit(1).run()
	)
