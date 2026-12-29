import frappe
from frappe.desk.form import assign_to as frappe_assignment

# an assignee gets full access to these records, so only a user who can edit one changes its assignees
ACCESS_BY_ASSIGNMENT = {"crm lead": "CRM Lead", "crm deal": "CRM Deal"}


def check_can_assign(doctype: str, name: str | int) -> None:
	# the database compares names without case, so "crm lead" would assign a CRM Lead too
	if doctype := ACCESS_BY_ASSIGNMENT.get(str(doctype).strip().lower()):
		frappe.get_doc(doctype, name).check_permission("write")


@frappe.whitelist(methods=["POST"])  # nosemgrep: overusing-args
def add(args: dict | None = None) -> list[dict]:
	"""Assign users to a record, as frappe.desk.form.assign_to.add.

	A lead or deal needs write access.
	args: {doctype, name, assign_to: [user], description}; default the request's own parameters.
	"""
	args = args or frappe.local.form_dict
	check_can_assign(args.get("doctype"), args.get("name"))
	return frappe_assignment._add(args, ignore_permissions=False, validate_assignees=True)


@frappe.whitelist(methods=["POST"])
def add_multiple() -> None:
	"""Assign users to many records, all or none.

	Takes the request parameters of frappe.desk.form.assign_to.add_multiple: doctype,
	name (a JSON list of names) and assign_to (a JSON list of users).
	"""
	args = frappe.local.form_dict
	for name in frappe.parse_json(args.get("name")):
		check_can_assign(args.get("doctype"), name)
	frappe_assignment.add_multiple()


@frappe.whitelist(methods=["POST"])
def remove(doctype: str, name: str | int, assign_to: str) -> list[dict]:
	"""Remove a user from a record's assignees, as frappe.desk.form.assign_to.remove.

	doctype: the record's DocType.
	name: the record's name.
	assign_to: the user to remove.
	"""
	check_can_assign(doctype, name)
	return frappe_assignment.remove(doctype, name, assign_to)


@frappe.whitelist(methods=["POST"])
def remove_multiple() -> None:
	"""Remove every assignee of many records, all or none.

	Takes the request parameters of frappe.desk.form.assign_to.remove_multiple: doctype and
	names (a JSON list of names).
	"""
	args = frappe.local.form_dict
	for name in frappe.parse_json(args.get("names")):
		check_can_assign(args.get("doctype"), name)
	frappe_assignment.remove_multiple(args.get("doctype"), args.get("names"))
