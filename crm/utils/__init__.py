import functools
import re
from email.utils import parseaddr

import frappe
import phonenumbers
from frappe import _
from frappe.core.doctype.comment.comment import Comment
from frappe.core.doctype.communication.communication import Communication
from frappe.utils import floor, now
from phonenumbers import NumberParseException
from phonenumbers import PhoneNumberFormat as PNF

FALLBACK_REGION = "IN"
# Mail providers anyone can sign up with: their domain says nothing about the sender's company.
FREE_EMAIL_DOMAINS = [
	"gmail.com",
	"googlemail.com",
	"yahoo.com",
	"yahoo.co.in",
	"yahoo.co.uk",
	"ymail.com",
	"hotmail.com",
	"outlook.com",
	"live.com",
	"msn.com",
	"icloud.com",
	"me.com",
	"mac.com",
	"aol.com",
	"proton.me",
	"protonmail.com",
	"gmx.com",
	"gmx.net",
	"gmx.de",
	"zoho.com",
	"zohomail.com",
	"yandex.com",
	"yandex.ru",
	"mail.com",
	"mail.ru",
	"rediffmail.com",
	"qq.com",
	"163.com",
	"126.com",
]


def get_default_region() -> str:
	"""ISO 3166 alpha-2 region used to parse numbers typed without a country code,
	taken from the site's System Settings country."""
	country = frappe.db.get_single_value("System Settings", "country")
	if not country:
		return FALLBACK_REGION
	from frappe.geo.country_info import get_country_info

	code = get_country_info(country).get("code")
	return code.upper() if code else FALLBACK_REGION


def normalize_phone(phone_number: str | None, region: str | None = None) -> str:
	"""Canonical E.164 form of a phone number, so numbers typed in different formats
	compare equal. A number that cannot be parsed as valid keeps its digits behind a
	plus sign, which is still stable across spacing and punctuation."""
	if not phone_number:
		return ""
	raw = phone_number.strip()
	digits = re.sub(r"\D", "", raw)
	if not digits:
		return ""

	region = region or get_default_region()
	for candidate in (raw, f"+{digits}"):
		try:
			parsed = phonenumbers.parse(candidate, region)
		except NumberParseException:
			continue
		if phonenumbers.is_valid_number(parsed):
			return phonenumbers.format_number(parsed, PNF.E164)
	return f"+{digits}"


def phone_search_digits(phone_number: str, region: str | None = None) -> str:
	"""Digits to prefilter phone columns with SQL LIKE before comparing normalized values:
	the national number when the number is valid, otherwise every digit."""
	region = region or get_default_region()
	try:
		parsed = phonenumbers.parse(phone_number, region)
		if phonenumbers.is_valid_number(parsed):
			return str(parsed.national_number)
	except NumberParseException:
		pass
	return re.sub(r"\D", "", phone_number or "")


def seconds_to_duration(seconds: float | int) -> str:
	if not seconds:
		return "0s"

	hours = floor(seconds // 3600)
	minutes = floor((seconds % 3600) // 60)
	seconds = floor((seconds % 3600) % 60)

	# 1h 0m 0s -> 1h
	# 0h 1m 0s -> 1m
	# 0h 0m 1s -> 1s
	# 1h 1m 0s -> 1h 1m
	# 1h 0m 1s -> 1h 1s
	# 0h 1m 1s -> 1m 1s
	# 1h 1m 1s -> 1h 1m 1s

	if hours and minutes and seconds:
		return f"{hours}h {minutes}m {seconds}s"
	elif hours and minutes:
		return f"{hours}h {minutes}m"
	elif hours and seconds:
		return f"{hours}h {seconds}s"
	elif minutes and seconds:
		return f"{minutes}m {seconds}s"
	elif hours:
		return f"{hours}h"
	elif minutes:
		return f"{minutes}m"
	elif seconds:
		return f"{seconds}s"
	else:
		return "0s"


def is_admin(user: str | None = None) -> bool:
	"""
	Check whether `user` is an admin

	:param user: User to check against, defaults to current user
	:return: Whether `user` is an admin
	"""
	user = user or frappe.session.user
	return user == "Administrator"


def is_sales_user(user: str | None = None) -> bool:
	"""
	Check whether `user` is an agent

	:param user: User to check against, defaults to current user
	:return: Whether `user` is an agent
	"""
	user = user or frappe.session.user
	return is_admin() or "Sales Manager" in frappe.get_roles(user) or "Sales User" in frappe.get_roles(user)


def sales_user_only(fn: callable) -> callable:
	"""Decorator to validate if user is an agent."""

	@functools.wraps(fn)
	def wrapper(*args, **kwargs):
		if not is_sales_user():
			frappe.throw(
				msg=_("You are not permitted to access this resource."),
				title=_("Not Allowed"),
				exc=frappe.PermissionError,
			)

		return fn(*args, **kwargs)

	return wrapper


def is_unattended() -> bool:
	flags = frappe.flags
	return bool(flags.in_import or flags.in_patch or flags.in_install or flags.in_migrate)


def is_frappe_version(version: str, above: bool = False, below: bool = False):
	from frappe.pulse.utils import get_frappe_version

	current_version = get_frappe_version()
	major_version = int(current_version.split(".")[0])
	target_version = int(version.split(".")[0])

	if above:
		return major_version >= target_version
	if below:
		return major_version < target_version
	return major_version == target_version


def _should_update_modified(doc: Communication | Comment) -> bool:
	if not frappe.db.get_single_value("FCRM Settings", "update_timestamp_on_new_communication"):
		return False

	if not (doc.reference_doctype and doc.reference_name):
		return False

	if doc.reference_doctype not in ["CRM Lead", "CRM Deal"]:
		return False

	if doc.doctype not in ["Comment", "Communication"]:
		return False

	return True


def create_lead_from_incoming_email(doc: Communication, method: str | None = None):
	if doc.doctype != "Communication":
		return

	if doc.sent_or_received != "Received" and doc.communication_type != "Communication":
		return

	if doc.reference_doctype and doc.reference_name:
		return

	if not doc.email_account:
		return

	create_lead_enabled = frappe.db.get_value(
		"Email Account", doc.email_account, "create_lead_from_incoming_email"
	)
	if not create_lead_enabled:
		return

	if frappe.db.exists("CRM Lead", {"email": doc.sender}):
		return

	if is_automated_email_sender(doc.sender):
		return

	lead = new_lead_from_sender(doc.sender, doc.sender_full_name)
	lead.insert(ignore_permissions=True)

	doc.reference_doctype = "CRM Lead"
	doc.reference_name = lead.name
	doc.save(ignore_permissions=True)


def new_lead_from_sender(email: str, full_name: str | None):
	"""An unsaved CRM Lead for an email sender: name from the sender name, source Email when it exists."""
	lead = frappe.new_doc("CRM Lead")
	lead.email = email

	if full_name:
		lead.first_name = full_name.split(" ")[0]
		lead.last_name = full_name.split(" ")[-1] if len(full_name.split(" ")) > 1 else ""
	else:
		lead.first_name = email.split("@")[0]

	if frappe.db.exists("CRM Lead Source", "Email"):
		lead.source = "Email"
	return lead


_AUTOMATED_SENDER_LOCAL_PARTS = frozenset(
	{
		"no-reply",
		"noreply",
		"no_reply",
		"donotreply",
		"do-not-reply",
		"do_not_reply",
		"mailer-daemon",
		"mailer_daemon",
		"postmaster",
	}
)


def is_automated_email_sender(sender: str | None) -> bool:
	"""Newsletters and machine mail should not become CRM Leads.

	Communication does not store the raw headers, so Auto-Submitted and
	List-Unsubscribe cannot be checked here. The local-part is the signal
	that is always on the document.
	"""
	if not sender or "@" not in sender:
		return False

	# Communication.sender may be "Notifications <no-reply@example.com>".
	match = re.search(r"<?([^<>\s]+@[^<>\s]+)>?", sender)
	address = match.group(1) if match else sender
	local = address.split("@", 1)[0].strip().lower()
	local = re.sub(r"\+.*$", "", local)
	if local in _AUTOMATED_SENDER_LOCAL_PARTS:
		return True
	# Prefixed machine addresses such as sc-noreply@google.com.
	return local.endswith(("-noreply", "_noreply", "-no-reply", "_no-reply"))


def on_comment_insert(doc: Comment, method: str | None = None):
	if not (doc.reference_doctype and doc.reference_name):
		return

	if doc.reference_doctype not in ["CRM Lead", "CRM Deal"] or doc.comment_type != "Comment":
		return

	if not _should_update_modified(doc):
		return

	if doc.reference_doctype and doc.reference_name:
		frappe.enqueue(update_modified_background, doctype=doc.reference_doctype, docname=doc.reference_name)


def update_modified_background(doctype: str, docname: str):
	frappe.db.set_value(doctype, docname, "modified", now(), update_modified=False)


def on_communication_insert(doc: Communication, method: str | None = None):
	create_lead_from_incoming_email(doc)


def on_communication_update(doc: Communication, method: str | None = None):
	if not (doc.reference_doctype and doc.reference_name):
		return

	if doc.reference_doctype not in ["CRM Lead", "CRM Deal"]:
		return

	_record_email_interaction(doc)

	if _should_update_modified(doc):
		frappe.db.set_value(
			doc.reference_doctype, doc.reference_name, "modified", now(), update_modified=False
		)


def _record_email_interaction(doc: Communication):
	# Circular import: crm.api imports crm.utils.
	from crm.api.activity.interactions import record

	direction = {"Received": "Inbound", "Sent": "Outbound"}.get(doc.sent_or_received)
	if doc.communication_type != "Communication" or not direction or frappe.flags.crm_automated_email:
		return
	record(
		doc.reference_doctype,
		doc.reference_name,
		direction,
		doc.communication_date or doc.creation,
		_email_reply(doc) if direction == "Inbound" else None,
		status_source="Email",
		user=doc.owner,
	)


def _email_reply(doc: Communication):
	from crm.api.activity.reply_alerts import Reply

	sender_email, sender_name = get_email_sender(doc.sender, doc.sender_full_name)
	return Reply(
		channel="Email",
		source_doctype=doc.doctype,
		source_name=doc.name,
		sender_name=sender_name,
		preview=doc.subject,
		sender_user=frappe.utils.get_user_by_email(sender_email, include_standard_users=True),
		sender=sender_email,
	)


def get_email_sender(sender: str | None, full_name: str | None) -> tuple[str, str | None]:
	"""A received email's address, lower case, and its sender's name.

	No name when the mail gives only the address."""
	parsed_name, address = parseaddr(sender or "")
	address = address.strip().lower()
	name = full_name or parsed_name
	return address, (name if name and name.strip().lower() != address else None)
