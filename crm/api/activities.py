import frappe

from crm.api import record
from crm.api.activity import activities
from crm.api.deprecation import moved_to


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(record.get_activities)
def get_activities(name: str):
	return activities.get_activities(name)
