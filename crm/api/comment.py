import frappe

from crm.api import activity
from crm.api.deprecation import moved_to


@frappe.whitelist(methods=["POST"])
@moved_to(activity.add_comment)
def add_comment(reference_doctype: str, reference_name: str, content: str, attachments: list | None = None):
	return activity.add_comment(reference_doctype, reference_name, content, attachments)
