import frappe

from crm.api import settings
from crm.api.deprecation import moved_to


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(settings.get_assignment_rules_list)
def get_assignment_rules_list():
	return settings.get_assignment_rules_list()


@frappe.whitelist(methods=["POST"])
@moved_to(settings.duplicate_assignment_rule)
def duplicate_assignment_rule(docname: str, new_name: str):
	return settings.duplicate_assignment_rule(docname, new_name)
