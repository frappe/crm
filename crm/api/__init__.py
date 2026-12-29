from urllib.parse import urlencode

import frappe
from frappe import _
from frappe.core.api.file import get_max_file_size
from frappe.rate_limiter import rate_limit
from frappe.translate import get_all_translations
from frappe.utils import get_user_by_email

from crm.api.deprecation import moved_to
from crm.utils import is_frappe_version


@frappe.whitelist(allow_guest=True, methods=["GET", "POST"], rate_limit=None)  # nosemgrep: guest-whitelisted-method  # fmt: skip
def get_translations():
	if frappe.session.user != "Guest":
		language = frappe.db.get_value("User", frappe.session.user, "language")
	else:
		language = frappe.db.get_single_value("System Settings", "language")
	# fallback to system language if user language is not set
	language = language or frappe.db.get_single_value("System Settings", "language")

	return get_all_translations(language)


def check_app_permission():
	if frappe.session.user == "Administrator":
		return True

	allowed_modules = []

	if is_frappe_version("15"):
		allowed_modules = frappe.config.get_modules_from_all_apps_for_user()
	elif is_frappe_version("16", above=True):
		from frappe.utils.modules import get_modules_from_all_apps_for_user

		allowed_modules = get_modules_from_all_apps_for_user()

	allowed_modules = [x["module_name"] for x in allowed_modules]
	if "FCRM" not in allowed_modules:
		return False

	roles = frappe.get_roles()
	if any(role in ["System Manager", "Sales User", "Sales Manager"] for role in roles):
		return True

	return False


@frappe.whitelist(allow_guest=True, methods=["GET"])  # nosemgrep: guest-whitelisted-method
@rate_limit(limit=10, seconds=60 * 60)
def accept_invitation(key: str | None = None):
	if not key:
		frappe.throw(_("Invalid or expired key"))

	result = frappe.db.get_all("CRM Invitation", filters={"key": key}, pluck="name")
	if not result:
		frappe.throw(_("Invalid or expired key"))
	invitation = frappe.get_doc("CRM Invitation", result[0])

	frappe.local.response["type"] = "redirect"
	invitee = get_user_by_email(invitation.email)
	if invitee and frappe.session.user != invitee:
		accept_url = f"/api/method/crm.api.accept_invitation?key={key}"
		frappe.local.response["location"] = "/login?" + urlencode({"redirect-to": accept_url})
		return

	user, is_new_user = invitation.accept()

	# this is a GET request, which is rolled back unless a commit is requested
	frappe.local.flags.commit = True

	if is_new_user:
		# a new user has no password yet, send them to the set password page
		# which logs them in and redirects to /crm once the password is set
		frappe.local.response["location"] = user._reset_password()
	else:
		frappe.local.response["location"] = "/crm"


# imported last: the record and activity packages import modules that import this one
from crm.api import activity, record, team
from crm.api.activity import ui as activity_ui
from crm.api.record import ui as record_ui


@frappe.whitelist(methods=["DELETE", "POST"])
@moved_to(record.delete_attachment)
def delete_attachment(doctype: str, docname: str, file_url: str):
	record.delete_attachment(doctype, docname, file_url)


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(record_ui.get_file_uploader_defaults)
def get_file_uploader_defaults(doctype: str):
	if doctype:
		return record_ui.get_file_uploader_defaults(doctype)
	return {
		"allowed_file_types": frappe.get_system_settings("allowed_file_extensions"),
		"max_file_size": get_max_file_size(),
		"max_number_of_files": None,
		"make_attachments_public": False,
	}


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(activity_ui.get_user_signature)
def get_user_signature():
	return activity_ui.get_user_signature()


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(activity.get_unsubscribed_emails)
def get_unsubscribed_emails(emails: list[str], doctype: str, name: str) -> list[str]:
	return activity.get_unsubscribed_emails(emails, doctype, name)


@frappe.whitelist(methods=["POST"])
@moved_to(team.invite_by_email)
def invite_by_email(emails: str, role: str):
	return team.invite_by_email(emails, role)
