import frappe
from typing import Any


def ensure_organization_fields():
	"""Retained for backwards compatibility. Schema is defined in DocType."""
	pass


@frappe.whitelist()
def get_organization_tab_counts() -> dict[str, Any]:
	"""Dynamic counts for All, Active, and Inactive organization tabs."""
	user = frappe.session.user
	from crm.api.security import is_admin_only, get_organization_permission_conditions

	is_admin = is_admin_only(user)

	if is_admin:
		all_count = frappe.db.count("CRM Organization")
		active_count = frappe.db.sql("""
			SELECT COUNT(*) FROM `tabCRM Organization`
			WHERE status = 'Active' OR status IS NULL OR status = ''
		""")[0][0]
		inactive_count = frappe.db.sql("""
			SELECT COUNT(*) FROM `tabCRM Organization`
			WHERE status = 'Inactive'
		""")[0][0]
	else:
		cond = get_organization_permission_conditions(user)
		base_where = f"WHERE ({cond})" if cond else ""
		all_count = frappe.db.sql(f"SELECT COUNT(*) FROM `tabCRM Organization` {base_where}")[0][0]

		active_where = (
			f"WHERE ({cond}) AND (`tabCRM Organization`.status = 'Active' OR `tabCRM Organization`.status IS NULL OR `tabCRM Organization`.status = '')"
			if cond
			else "WHERE (`tabCRM Organization`.status = 'Active' OR `tabCRM Organization`.status IS NULL OR `tabCRM Organization`.status = '')"
		)
		active_count = frappe.db.sql(f"SELECT COUNT(*) FROM `tabCRM Organization` {active_where}")[0][0]

		inactive_where = (
			f"WHERE ({cond}) AND `tabCRM Organization`.status = 'Inactive'"
			if cond
			else "WHERE `tabCRM Organization`.status = 'Inactive'"
		)
		inactive_count = frappe.db.sql(f"SELECT COUNT(*) FROM `tabCRM Organization` {inactive_where}")[0][0]

	return {
		"all": all_count,
		"active": active_count,
		"inactive": inactive_count,
	}


@frappe.whitelist()
def update_organization_status(organization: str, status: str) -> dict[str, Any]:
	"""Update status of a CRM Organization to Active or Inactive, enforcing user permissions."""
	if status not in ("Active", "Inactive"):
		frappe.throw(frappe._("Status must be either Active or Inactive"), exc=frappe.ValidationError)

	doc = frappe.get_doc("CRM Organization", organization)
	doc.check_permission("write")
	doc.status = status
	doc.save()
	return {"name": doc.name, "status": doc.status}


@frappe.whitelist()
def bulk_update_organization_status(names: list | str, status: str) -> dict[str, Any]:
	"""Bulk update status of CRM Organizations to Active or Inactive, enforcing user permissions."""
	if status not in ("Active", "Inactive"):
		frappe.throw(frappe._("Status must be either Active or Inactive"), exc=frappe.ValidationError)

	if isinstance(names, str):
		names = frappe.parse_json(names)

	if not names:
		return {"updated": 0, "status": status}

	updated = 0
	for name in names:
		if not frappe.db.exists("CRM Organization", name):
			continue

		if not frappe.has_permission("CRM Organization", "write", doc=name):
			continue

		doc = frappe.get_doc("CRM Organization", name)
		doc.status = status
		doc.save()
		updated += 1

	return {"updated": updated, "status": status}
