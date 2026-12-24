import frappe
from frappe import _
from frappe.permissions import add_permission, update_permission_property
from frappe.query_builder.functions import Count
from frappe.utils import escape_html, now
from pypika import Criterion

from crm.api.activity.interactions import record
from crm.api.activity.reply_alerts import Reply
from crm.api.deprecation import moved_to
from crm.api.integrations import ui as integrations_ui
from crm.api.whatsapp_conversation import (
	HOLDER_DOCTYPES,
	ConversationHeldError,
	describe,
	holder,
	is_crm_account,
	move,
)
from crm.integrations.phone_lookup import find_by_phone, find_lead_or_deal_from_number
from crm.utils import normalize_phone

ALLOWED_WHATSAPP_ROLES = ["System Manager", "Sales Manager", "Sales User"]
LEAD_SOURCE = "WhatsApp"
INTERACTION_DIRECTIONS = {"Incoming": "Inbound", "Outgoing": "Outbound"}
# declared as the whatsapp app's `whatsapp_managed_doctypes`: CRM creates these itself
QUICK_CREATE_DOCTYPES = ("CRM Lead", "CRM Deal")
CONFIRM_PARAM = "confirm_whatsapp_recipient_change"
# whatsapp's composer endpoints: given a WA Profile name, a send joins that chat without linking it
COMPOSER_SENDS = frozenset(
	{
		"whatsapp.whatsapp.api.messages.send_message",
		"whatsapp.whatsapp.api.messages.send_template",
		"whatsapp.whatsapp.api.messages.send_flow",
	}
)


class WhatsAppRecipientChangeError(frappe.ValidationError):
	pass


class WhatsAppChatMoveError(WhatsAppRecipientChangeError):
	"""The change takes a chat from another lead or deal. Its own class because the client
	gets the exception's name but not the message's title."""


def validate_access() -> None:
	"""Registered as the WhatsApp app's `whatsapp_access_guard` hook, which calls it before
	every client-facing endpoint. The app permission-checks the reference document itself;
	this is CRM's orthogonal role policy on top."""
	if not any(role in ALLOWED_WHATSAPP_ROLES for role in frappe.get_roles()):
		frappe.throw(_("Only sales users can access WhatsApp features."), frappe.PermissionError)


def validate(doc, method):
	"""File the message under the lead or deal that holds its conversation, never a Contact."""
	if not is_crm_account(doc.whatsapp_account):
		return
	phone_number = _get_phone_number_from_profile(doc)
	if not phone_number:
		return

	held = holder(doc.to)
	refuse_split_send(doc, held)
	# A set reference is the sender's choice, or for a Flow response the record that sent the form.
	if not (doc.reference_doctype and doc.reference_docname):
		if record := held or _record_for_sender(doc, phone_number):
			doc.reference_doctype, doc.reference_docname = record
	# Never swallowed: a message filed under a record that does not hold its conversation splits the chat.
	if not held and doc.reference_doctype in HOLDER_DOCTYPES and doc.reference_docname:
		move(doc.to, doc.reference_doctype, doc.reference_docname)
	_link_contacts(doc.to, phone_number)


def refuse_split_send(doc, held: tuple[str, str] | None) -> None:
	"""A composer send filed under a lead or deal that does not hold its chat would split the chat:
	the answer arrives on the holder. Background sends, such as Notifications, file as before."""
	record = (doc.reference_doctype, doc.reference_docname)
	if not held or held == record or record[0] not in HOLDER_DOCTYPES or not record[1]:
		return
	if doc.direction != "Outgoing" or not doc.is_new() or not is_composer_send():
		return
	frappe.throw(
		_("This WhatsApp chat is on {0}, so its replies arrive there. Send from that record.").format(
			escape_html(describe(*held))
		),
		ConversationHeldError,
	)


def is_composer_send() -> bool:
	"""The request is one of whatsapp's send endpoints, through /api/method or /api/v2/method."""
	request = getattr(frappe.local, "request", None)
	return bool(request) and request.path.rstrip("/").rsplit("/", 1)[-1] in COMPOSER_SENDS


def _record_for_sender(doc, phone_number: str) -> tuple[str, str] | None:
	try:
		name, doctype = find_lead_or_deal_from_number(phone_number)
	except Exception:
		frappe.log_error(frappe.get_traceback(), "CRM WhatsApp: failed to resolve lead or deal from number")
		return None
	if name:
		return doctype, name

	if doc.direction == "Incoming" and (account := _quick_create_target(doc.whatsapp_account)):
		create = _create_lead if account.append_to == "CRM Lead" else _create_deal
		return account.append_to, create(doc, account)
	return None


def _quick_create_target(account: str | None):
	"""The account, when its `append_to` is CRM Lead or CRM Deal: its switch for creating one from a new sender."""
	if not account:
		return None
	account = frappe.get_cached_doc("WA Account", account)
	return account if account.append_to in QUICK_CREATE_DOCTYPES else None


def _create_lead(doc, account) -> str:
	"""The account's own mappings still apply, so an account set up before the switch existed
	keeps filling the fields it chose."""
	profile = frappe.get_cached_doc("WA Profile", doc.to)
	lead = frappe.new_doc("CRM Lead")
	lead.set(account.sender_field or "mobile_no", profile.phone_number)
	lead.set(account.sender_name_field or "first_name", profile.profile_name)
	if account.message_field:
		lead.set(account.message_field, doc.message)
	if account.timestamp_field:
		lead.set(account.timestamp_field, doc.timestamp)
	if frappe.db.exists("CRM Lead Source", LEAD_SOURCE):
		lead.source = LEAD_SOURCE
	lead.insert(ignore_permissions=True)
	return lead.name


def _create_deal(doc, account) -> str:
	"""A deal's mobile number comes from its primary contact, so the sender becomes that
	contact; an existing contact with the number is reused."""
	from crm.api.deal.creation import create_contact

	profile = frappe.get_cached_doc("WA Profile", doc.to)
	contact = create_contact({"first_name": profile.profile_name, "mobile_no": profile.phone_number})
	deal = frappe.new_doc("CRM Deal")
	deal.first_name = profile.profile_name
	deal.append("contacts", {"contact": contact, "is_primary": 1})
	if frappe.db.exists("CRM Lead Source", LEAD_SOURCE):
		deal.source = LEAD_SOURCE
	deal.insert(ignore_permissions=True)
	return deal.name


def _get_phone_number_from_profile(doc) -> str | None:
	"""Get phone number from the WhatsApp Profile linked via doc.to (Link field)."""
	profile_name = doc.get("to")
	if not profile_name:
		return None

	try:
		if not frappe.db.exists("WA Profile", profile_name):
			return None
		return frappe.db.get_value("WA Profile", profile_name, "phone_number")
	except Exception:
		return None


def _link_contacts(profile_name: str, phone_number: str) -> None:
	try:
		contacts = [
			match["docname"] for match in find_by_phone(phone_number) if match["doctype"] == "Contact"
		]
		profile = frappe.get_doc("WA Profile", profile_name)
		linked = {link.link_name for link in profile.links if link.link_doctype == "Contact"}
		missing = [contact for contact in contacts if contact not in linked]
		for contact in missing:
			profile.append("links", {"link_doctype": "Contact", "link_name": contact, "link_title": contact})
		if missing:
			profile.save(ignore_permissions=True)
	except Exception:
		frappe.log_error(frappe.get_traceback(), "CRM WhatsApp: failed to link profile to contacts")


def update_reference_modified(doc, method=None):
	"""A sent or received message bumps its lead or deal's modified time, as an email does.

	A reaction, added or removed, is not a message: see `record_interaction`."""
	if doc.reaction is not None or doc.reference_doctype not in ("CRM Lead", "CRM Deal"):
		return
	if not doc.reference_docname:
		return
	if not frappe.db.get_single_value("FCRM Settings", "update_timestamp_on_new_communication"):
		return
	frappe.db.set_value(
		doc.reference_doctype, doc.reference_docname, "modified", now(), update_modified=False
	)


def record_interaction(doc, method=None):
	"""A reaction is not a message, so it neither asks for nor gives a reply. Removing one stores an
	empty `reaction`, and only a message stores none. `creation` and not `timestamp`: the webhook
	stores an incoming `timestamp` in the server's own time zone, which can differ from the site's,
	so it does not compare with the time of an email or an outgoing message."""
	if doc.reaction is not None or not doc.reference_docname:
		return
	record(
		doc.reference_doctype,
		doc.reference_docname,
		INTERACTION_DIRECTIONS.get(doc.direction),
		doc.creation,
		_whatsapp_reply(doc) if doc.direction == "Incoming" else None,
		status_source="WhatsApp",
		user=doc.owner,
	)


def _whatsapp_reply(doc) -> Reply:
	sender, sender_name = get_whatsapp_sender(doc.to)
	return Reply(
		channel="WhatsApp",
		source_doctype=doc.doctype,
		source_name=doc.name,
		sender_name=sender_name,
		preview=doc.message,
		sender=sender,
	)


def get_whatsapp_sender(profile: str | None) -> tuple[str | None, str | None]:
	"""An incoming message's number and its sender's WhatsApp name, from its `to` profile.

	No name when WhatsApp gave none: the profile then holds the number as its name."""
	fields = ["profile_name", "phone_number"]
	row = (profile and frappe.db.get_value("WA Profile", profile, fields, as_dict=True)) or frappe._dict()
	name = row.profile_name
	if name and normalize_phone(name) == normalize_phone(row.phone_number):
		name = None
	return row.phone_number or None, name or None


def count_conversation(doctype: str, docname: str, phone_number: str) -> int:
	"""Messages the WhatsApp tab of this record shows for the given number, the same ones the whatsapp
	app's get_messages shows: a Deal also shows the messages of the Lead it was converted from, and a
	linked conversation adds its messages filed under nothing or under a document the user can read."""
	target = normalize_phone(phone_number)
	if not target or not frappe.db.exists("DocType", "WA Message"):
		return 0

	references = [(doctype, docname)]
	if doctype == "CRM Deal" and (lead := frappe.db.get_value("CRM Deal", docname, "lead")):
		references.append(("CRM Lead", lead))

	Message = frappe.qb.DocType("WA Message")
	Profile = frappe.qb.DocType("WA Profile")
	Link = frappe.qb.DocType("Dynamic Link")
	linked_profiles = (
		frappe.qb.from_(Link)
		.select(Link.parent)
		.where(Link.parenttype == "WA Profile")
		.where(
			Criterion.any(
				(Link.link_doctype == ref_doctype) & (Link.link_name == ref_docname)
				for ref_doctype, ref_docname in references
			)
		)
	)
	rows = (
		frappe.qb.from_(Message)
		.join(Profile)
		.on(Message.to == Profile.name)
		.select(Profile.phone_number, Message.reference_doctype, Message.reference_docname, Count("*"))
		.where(
			Criterion.any(
				(Message.reference_doctype == ref_doctype) & (Message.reference_docname == ref_docname)
				for ref_doctype, ref_docname in references
			)
			| Message.to.isin(linked_profiles)
		)
		.groupby(Profile.phone_number, Message.reference_doctype, Message.reference_docname)
	).run()

	readable = dict.fromkeys(references, True)
	return sum(
		count
		for phone, ref_doctype, ref_docname, count in rows
		if normalize_phone(phone) == target and can_read_filing((ref_doctype, ref_docname), readable)
	)


def can_read_filing(filing: tuple, readable: dict) -> bool:
	"""True unless the message is filed under a document the user cannot read, as in get_messages."""
	if not all(filing):
		return True
	if filing not in readable:
		can_read = True
		if frappe.db.exists(*filing):
			can_read = frappe.has_permission(filing[0], "read", filing[1])
		readable[filing] = bool(can_read)
	return readable[filing]


@frappe.whitelist()
@moved_to(integrations_ui.is_whatsapp_enabled)
def is_whatsapp_enabled():
	return integrations_ui.is_whatsapp_enabled()


@frappe.whitelist()
@moved_to(integrations_ui.is_whatsapp_installed)
def is_whatsapp_installed():
	return integrations_ui.is_whatsapp_installed()


# What each sales role gets on the whatsapp app's DocTypes. Sales Users get no WA Settings:
# its API URL and webhook values are for managers.
SALES_ROLE_ACCESS = {
	"WA Message": {"Sales Manager": "full", "Sales User": "full"},
	"WA Template": {"Sales Manager": "full", "Sales User": "full"},
	# delete_flow deletes only Draft Flows; a plain delete would skip that rule.
	"WA Flow": {"Sales Manager": "full", "Sales User": "write"},
	"WA Settings": {"Sales Manager": "full"},
	# The app creates and links profiles itself.
	"WA Profile": {"Sales Manager": "full", "Sales User": "read"},
	# The template form links to accounts, and accounts hold Meta credentials.
	"WA Account": {"Sales Manager": "full", "Sales User": "read"},
}
# Rights each access level adds to read.
ACCESS_RIGHTS = {
	"read": (),
	"write": ("write", "create", "share", "email", "print", "report", "export"),
	"full": ("write", "create", "delete", "share", "email", "print", "report", "export"),
}


def add_roles():
	if "whatsapp" not in frappe.get_installed_apps():
		return

	remove_sales_user_settings_access()
	for doctype in installed(list(SALES_ROLE_ACCESS)):
		for role, access in SALES_ROLE_ACCESS[doctype].items():
			if frappe.db.exists("Custom DocPerm", {"parent": doctype, "role": role}):
				continue
			add_permission(doctype, role, 0, "read")
			for right in ACCESS_RIGHTS[access]:
				update_permission_property(doctype, role, 0, right, 1)


def remove_sales_user_settings_access():
	"""A Sales User row can come back with WA Settings itself, such as when it is renamed from
	frappe_whatsapp's WhatsApp Settings, so every migrate removes it."""
	filters = {"parent": "WA Settings", "role": "Sales User"}
	if frappe.db.exists("Custom DocPerm", filters):
		frappe.db.delete("Custom DocPerm", filters)
		frappe.clear_cache(doctype="WA Settings")


def installed(doctypes: list[str]) -> list[str]:
	"""An older whatsapp release lacks some DocTypes, such as WA Flow, and CRM may update first."""
	return [doctype for doctype in doctypes if frappe.db.exists("DocType", doctype)]
