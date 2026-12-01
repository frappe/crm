# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.automation.doctype.automation_flow.automation_flow import WAIT_STEP_TYPES
from frappe.automation_engine.actions.base import get_action
from frappe.permissions import get_role_permissions


def limit_to_author(doc, method=None):
	"""Any other run-as identity borrows someone else's permissions, so a non-System Manager's
	flow runs as its author and may only use steps the author could do by hand."""
	if is_system_manager():
		return
	doc.run_as = "Automation User"
	doc.automation_user = frappe.session.user
	check_readable_targets(doc)
	check_step_permissions(doc)


def check_readable_targets(doc):
	for doctype in {doc.document_type, *doc.get_action_targets().values()} - {None}:
		if not has_role_permission(doctype, "read"):
			frappe.throw(_("You cannot read {0}").format(_(doctype)), frappe.PermissionError)


def check_step_permissions(doc):
	targets = doc.get_action_targets()
	for row in doc.actions:
		if row.step_type in (*WAIT_STEP_TYPES, "If"):
			continue
		action = get_action(row.action_type)
		params = frappe.parse_json(row.params) if row.params else {}
		if row.action_type == "RunScript" or action.output_doctype(params) == "Automation Flow":
			frappe.throw(
				_("Row {0}: only a System Manager can add this step").format(row.idx), frappe.PermissionError
			)
		if params.get("sender") and params["sender"] != frappe.session.user:
			frappe.throw(
				_("Row {0}: you can only send email as yourself").format(row.idx), frappe.PermissionError
			)
		if action.requires_document and targets.get(row.target):
			check(targets[row.target], "write", row)
		if created := action.output_doctype(params):
			check(created, "create", row)
		targets.update(action.output_targets(params, row.output_alias))


def check(doctype, ptype, row):
	if not has_role_permission(doctype, ptype):
		frappe.throw(
			_("Row {0}: you do not have {1} permission on {2}").format(row.idx, _(ptype), _(doctype)),
			frappe.PermissionError,
		)


def has_role_permission(doctype, ptype) -> bool:
	# role permissions only: a record shared with the user must not count
	perms = get_role_permissions(frappe.get_meta(doctype))
	return bool(perms.get(ptype) or perms.get("if_owner", {}).get(ptype))


def get_run_permission_query_conditions(user: str | None = None) -> str:
	user = user or frappe.session.user
	if is_system_manager(user):
		return ""
	return (
		"`tabAutomation Run`.`automation` in "
		f"(select name from `tabAutomation Flow` where owner = {frappe.db.escape(user)})"
	)


def has_run_permission(doc, ptype: str, user: str | None = None) -> bool:
	user = user or frappe.session.user
	return is_system_manager(user) or frappe.db.get_value("Automation Flow", doc.automation, "owner") == user


def is_system_manager(user: str | None = None) -> bool:
	return "System Manager" in frappe.get_roles(user)


def is_admin_flow(rule) -> bool:
	"""Whether a System Manager both created and last saved the flow, as frappe decides it."""
	return bool(rule and rule.get("owner") and rule.get("modified_by")) and (
		is_system_manager(rule.owner) and is_system_manager(rule.modified_by)
	)
