from urllib.parse import urlencode

import frappe
from bs4 import BeautifulSoup
from frappe import _
from frappe.core.api.file import get_max_file_size
from frappe.rate_limiter import rate_limit
from frappe.translate import get_all_translations
from frappe.utils import cstr, split_emails, validate_email_address

from crm.utils import is_frappe_version, sales_user_only


@frappe.whitelist(allow_guest=True)  # nosemgrep: guest-whitelisted-method
def get_translations():
	if frappe.session.user != "Guest":
		language = frappe.db.get_value("User", frappe.session.user, "language")
	else:
		language = frappe.db.get_single_value("System Settings", "language")

	return get_all_translations(language)


@frappe.whitelist()
def get_user_signature():
	user = frappe.session.user
	user_email_signature = (
		frappe.db.get_value(
			"User",
			user,
			"email_signature",
		)
		if user
		else None
	)

	signature = user_email_signature or frappe.db.get_value(
		"Email Account",
		{"default_outgoing": 1, "add_signature": 1},
		"signature",
	)

	if not signature:
		return

	soup = BeautifulSoup(signature, "html.parser")
	html_signature = soup.find("div", {"class": "ql-editor read-mode"})
	_signature = None
	if html_signature:
		_signature = html_signature.renderContents()
	content = ""
	if cstr(_signature) or signature:
		content = f'<br><p class="signature">{signature}</p>'
	return content


MAX_UNSUBSCRIBED_CHECK = 200


@frappe.whitelist(methods=["GET", "POST"])
@frappe.read_only()
@sales_user_only
def get_unsubscribed_emails(emails: list[str], doctype: str, name: str) -> list[str]:
	"""The given addresses that opted out of the record's emails.

	Mirrors the filter in frappe's QueueBuilder, which drops these recipients without an error.
	The answer holds only addresses from `emails`, so it is never longer than the input.
	A read, it also takes POST, because a list of addresses does not fit a query string.

	emails: the email's To, Cc and Bcc addresses, at most 200.
	doctype: the record's DocType.
	name: the record's name.
	"""
	from crm.api.generic_pages import doctype_opens_in_crm

	if not name or not doctype_opens_in_crm(doctype):
		frappe.throw(_("Select a record that opens in CRM"), frappe.PermissionError)
	# the opt-outs of a record outside the pipeline are for those who may email from it
	ptype = "read" if doctype in ("CRM Lead", "CRM Deal") else "email"
	frappe.has_permission(doctype, ptype, name, throw=True)
	if not emails:
		return []
	if len(emails) > MAX_UNSUBSCRIBED_CHECK:
		frappe.throw(
			_("Check at most {0} addresses at a time").format(MAX_UNSUBSCRIBED_CHECK),
			frappe.ValidationError,
		)

	EmailUnsubscribe = frappe.qb.DocType("Email Unsubscribe")
	return (
		frappe.qb.from_(EmailUnsubscribe)
		.select(EmailUnsubscribe.email)
		.distinct()
		.where(EmailUnsubscribe.email.isin(emails))
		.where(
			(EmailUnsubscribe.global_unsubscribe == 1)
			| ((EmailUnsubscribe.reference_doctype == doctype) & (EmailUnsubscribe.reference_name == name))
		)
		.run(pluck=True)
	)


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


@frappe.whitelist(allow_guest=True)  # nosemgrep: guest-whitelisted-method
@rate_limit(limit=10, seconds=60 * 60)
def accept_invitation(key: str | None = None):
	if not key:
		frappe.throw(_("Invalid or expired key"))

	result = frappe.db.get_all("CRM Invitation", filters={"key": key}, pluck="name")
	if not result:
		frappe.throw(_("Invalid or expired key"))
	invitation = frappe.get_doc("CRM Invitation", result[0])

	frappe.local.response["type"] = "redirect"
	if frappe.db.exists("User", invitation.email) and frappe.session.user != invitation.email:
		accept_url = f"/api/method/crm.api.accept_invitation?key={key}"
		frappe.local.response["location"] = "/login?" + urlencode({"redirect-to": accept_url})
		return

	is_new_user = invitation.accept()

	# this is a GET request, which is rolled back unless a commit is requested
	frappe.local.flags.commit = True

	if is_new_user:
		# a new user has no password yet, send them to the set password page
		# which logs them in and redirects to /crm once the password is set
		user = frappe.get_doc("User", invitation.email)
		frappe.local.response["location"] = user._reset_password()
	else:
		frappe.local.response["location"] = "/crm"


@frappe.whitelist()
def invite_by_email(emails: str, role: str):
	from crm.fcrm.doctype.crm_invitation.crm_invitation import expire_invitations, validate_can_invite

	frappe.only_for(["Sales Manager", "System Manager"], True)
	validate_can_invite(role)

	if not emails:
		return
	email_string = validate_email_address(emails, throw=False)
	email_list = split_emails(email_string)
	if not email_list:
		return
	# the daily job may not have expired them yet
	expire_invitations(email_list)
	existing_members = frappe.db.get_all("User", filters={"email": ["in", email_list]}, pluck="email")
	existing_invites = frappe.db.get_all(
		"CRM Invitation",
		filters={
			"email": ["in", email_list],
			"role": ["in", ["System Manager", "Sales Manager", "Sales User"]],
			"status": "Pending",
		},
		pluck="email",
	)

	to_invite = list(set(email_list) - set(existing_members) - set(existing_invites))

	for email in to_invite:
		frappe.get_doc(doctype="CRM Invitation", email=email, role=role).insert(ignore_permissions=True)

	return {
		"existing_members": existing_members,
		"existing_invites": existing_invites,
		"to_invite": to_invite,
	}


@frappe.whitelist(methods=["DELETE", "POST"])
def delete_attachment(doctype: str, docname: str, file_url: str):
	if not frappe.has_permission(doctype, doc=docname, ptype="write"):
		frappe.throw(_("You don't have permission to delete this attachment"), frappe.PermissionError)

	file_name = frappe.db.get_value(
		"File",
		{"file_url": file_url, "attached_to_doctype": doctype, "attached_to_name": docname},
		"name",
	)
	if file_name:
		frappe.delete_doc("File", file_name)


@frappe.whitelist()
def get_file_uploader_defaults(doctype: str):
	max_number_of_files = None
	make_attachments_public = False
	if doctype:
		meta = frappe.get_meta(doctype)
		max_number_of_files = meta.get("max_attachments")
		make_attachments_public = meta.get("make_attachments_public")

	return {
		"allowed_file_types": frappe.get_system_settings("allowed_file_extensions"),
		"max_file_size": get_max_file_size(),
		"max_number_of_files": max_number_of_files,
		"make_attachments_public": bool(make_attachments_public),
	}
