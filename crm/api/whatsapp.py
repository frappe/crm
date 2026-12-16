import frappe
from frappe import _
from frappe.permissions import add_permission, update_permission_property
from frappe.query_builder.functions import Count
from frappe.utils import now
from pypika import Criterion

from crm.api.activity.interactions import record
from crm.api.activity.reply_alerts import Reply
from crm.api.deprecation import moved_to
from crm.api.integrations import ui as integrations_ui
from crm.integrations.phone_lookup import find_by_phone, find_contact_lead_or_deal_from_number
from crm.utils import is_unattended, normalize_phone

ALLOWED_WHATSAPP_ROLES = ["System Manager", "Sales Manager", "Sales User"]
LEAD_SOURCE = "WhatsApp"
INTERACTION_DIRECTIONS = {"Incoming": "Inbound", "Outgoing": "Outbound"}
# declared as the whatsapp app's `whatsapp_managed_doctypes`: CRM creates these itself
QUICK_CREATE_DOCTYPES = ("CRM Lead", "CRM Deal")
CONFIRM_PARAM = "confirm_whatsapp_recipient_change"


class WhatsAppRecipientChangeError(frappe.ValidationError):
	pass


def validate_access() -> None:
	"""Registered as the WhatsApp app's `whatsapp_access_guard` hook, which calls it before
	every client-facing endpoint. The app permission-checks the reference document itself;
	this is CRM's orthogonal role policy on top."""
	if not any(role in ALLOWED_WHATSAPP_ROLES for role in frappe.get_roles()):
		frappe.throw(_("Only sales users can access WhatsApp features."), frappe.PermissionError)


def validate(doc, method):
	if not _is_crm_account(doc.whatsapp_account):
		return

	# A set reference is the sender's choice, or for a Flow response the record that sent the form.
	if not (doc.reference_doctype and doc.reference_docname):
		phone_number = _get_phone_number_from_profile(doc)
		if phone_number:
			_resolve_reference(doc, phone_number)

	_link_profile_to_crm_entities(doc)


def _resolve_reference(doc, phone_number: str) -> None:
	try:
		name, doctype = find_contact_lead_or_deal_from_number(phone_number)
	except Exception:
		frappe.log_error(frappe.get_traceback(), "CRM WhatsApp: failed to resolve contact from number")
		return

	if not name and doc.direction == "Incoming":
		account = _quick_create_target(doc.whatsapp_account)
		if account:
			create = _create_lead if account.append_to == "CRM Lead" else _create_deal
			name, doctype = create(doc, account), account.append_to

	if name:
		doc.reference_doctype = doctype
		doc.reference_docname = name


def _is_crm_account(account: str | None) -> bool:
	"""Another app's number is that app's business: CRM neither files its messages nor links its senders."""
	return bool(account) and frappe.get_cached_value("WA Account", account, "app") == "crm"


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


def _link_profile_to_crm_entities(doc) -> None:
	"""Link WhatsApp Profile to ALL matching CRM entities (Deal, Lead, Contact).

	Uses Dynamic Link table (WA Profile.links) to link to matching CRM entities.
	Idempotent: skips if already linked.
	"""
	profile_name = doc.get("to")
	if not profile_name:
		return

	try:
		if not frappe.db.exists("WA Profile", profile_name):
			return

		phone_number = frappe.db.get_value("WA Profile", profile_name, "phone_number")
		if not phone_number:
			return

		matches = find_by_phone(phone_number)
		if not matches:
			return

		profile = frappe.get_doc("WA Profile", profile_name)

		existing_links = {(link.link_doctype, link.link_name) for link in (profile.links or [])}

		needs_save = False
		for match in matches:
			doctype = match["doctype"]
			docname = match["docname"]
			key = (doctype, docname)

			if key not in existing_links:
				profile.append(
					"links",
					{
						"link_doctype": doctype,
						"link_name": docname,
						"link_title": docname,
					},
				)
				needs_save = True

		if needs_save:
			profile.flags.ignore_permissions = True
			profile.save(ignore_permissions=True)

	except Exception:
		frappe.log_error(frappe.get_traceback(), "CRM WhatsApp: failed to link profile to CRM entities")


def update_reference_modified(doc, method=None):
	"""A sent or received message bumps its lead or deal's modified time, as an email does."""
	if doc.reference_doctype not in ("CRM Lead", "CRM Deal") or not doc.reference_docname:
		return
	if not frappe.db.get_single_value("FCRM Settings", "update_timestamp_on_new_communication"):
		return
	frappe.db.set_value(
		doc.reference_doctype, doc.reference_docname, "modified", now(), update_modified=False
	)


def record_interaction(doc, method=None):
	"""A reaction is not a message, so it neither asks for nor gives a reply. `creation` and not
	`timestamp`: the webhook stores an incoming `timestamp` in the server's own time zone, which can
	differ from the site's, so it does not compare with the time of an email or an outgoing message."""
	if doc.reaction or not doc.reference_docname:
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
	profile = frappe.db.get_value("WA Profile", doc.to, ["profile_name", "phone_number"], as_dict=True)
	return Reply(
		channel="WhatsApp",
		source_doctype=doc.doctype,
		source_name=doc.name,
		sender_name=(profile and (profile.profile_name or profile.phone_number)) or _("A customer"),
		preview=doc.message,
	)


def guard_doc_recipient_change(doc) -> None:
	"""`guard_recipient_change` for a Lead or Deal being saved."""
	before = doc.get_doc_before_save()
	if doc.is_new() or not before:
		return
	guard_recipient_change(doc.doctype, doc.name, before.mobile_no, doc.mobile_no)


def guard_recipient_change(
	doctype: str, docname: str, old_number: str | None, new_number: str | None
) -> None:
	"""Refuse to move a Lead or Deal off a number it has a WhatsApp conversation with,
	unless the request carries the user's confirmation. Replies from the old number stop
	showing on the record after the change, so the user has to know before it happens."""
	if not old_number or normalize_phone(old_number) == normalize_phone(new_number):
		return
	if frappe.form_dict.get(CONFIRM_PARAM) or is_unattended() or not integrations_ui.is_whatsapp_installed():
		return

	count = count_conversation(doctype, docname, old_number)
	if not count:
		return

	record = _("deal") if doctype == "CRM Deal" else _("lead")
	if new_number:
		outcome = _("New messages will go to {0}.").format(new_number)
	else:
		outcome = _("You won't be able to message them from this {0}.").format(record)

	frappe.throw(
		_(
			"This {0} has {1} WhatsApp message(s) with {2}. After this change, their replies won't show here. {3}"
		).format(record, count, old_number, outcome),
		WhatsAppRecipientChangeError,
		title=_("Change WhatsApp recipient?"),
	)


def count_conversation(doctype: str, docname: str, phone_number: str) -> int:
	"""Messages the WhatsApp tab of this record shows for the given number, the same ones the whatsapp
	app's get_messages shows: a Deal also shows the messages of the Lead it was converted from, and a
	linked conversation adds its messages filed under nothing or under a document the user can read."""
	target = normalize_phone(phone_number)
	if not target:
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


def add_roles():
	if "whatsapp" not in frappe.get_installed_apps():
		return

	role_list = ["Sales Manager", "Sales User"]
	doctypes = [
		"WA Message",
		"WA Template",
		"WA Settings",
		"WA Profile",
	]
	for doctype in installed(doctypes):
		for role in role_list:
			if frappe.db.exists("Custom DocPerm", {"parent": doctype, "role": role}):
				continue
			add_permission(doctype, role, 0, "write")
			update_permission_property(doctype, role, 0, "create", 1)
			update_permission_property(doctype, role, 0, "delete", 1)
			update_permission_property(doctype, role, 0, "share", 1)
			update_permission_property(doctype, role, 0, "email", 1)
			update_permission_property(doctype, role, 0, "print", 1)
			update_permission_property(doctype, role, 0, "report", 1)
			update_permission_property(doctype, role, 0, "export", 1)

	# Read only: the template form links to accounts and Flows, and accounts hold Meta credentials.
	for doctype in installed(["WA Account", "WA Flow"]):
		for role in role_list:
			if not frappe.db.exists("Custom DocPerm", {"parent": doctype, "role": role}):
				add_permission(doctype, role, 0, "read")


def installed(doctypes: list[str]) -> list[str]:
	"""An older whatsapp release lacks some DocTypes, such as WA Flow, and CRM may update first."""
	return [doctype for doctype in doctypes if frappe.db.exists("DocType", doctype)]
