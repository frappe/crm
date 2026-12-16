import frappe

from crm.api import activity
from crm.api.deprecation import moved_to


@frappe.whitelist(methods=["POST"])
@moved_to(activity.cancel_scheduled_email)
def cancel_scheduled_email(name: str):
	return activity.cancel_scheduled_email(name)


@frappe.whitelist(methods=["POST"])
@moved_to(activity.send_scheduled_email_now)
def send_scheduled_email_now(name: str):
	activity.send_scheduled_email_now(name)
