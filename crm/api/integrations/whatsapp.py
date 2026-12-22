"""The WhatsApp tab's view of a chat that another lead or deal holds."""

import frappe
from frappe import _

from crm.api.integrations import ui as integrations_ui
from crm.api.whatsapp_conversation import (
	HOLDER_DOCTYPES,
	crm_conversations,
	crm_profile_links,
	holder,
	move,
	title,
)

HELD_CHATS_LIMIT = 50


@frappe.whitelist(methods=["GET"])
def get_conversation_elsewhere(doctype: str, name: str) -> dict | None:
	"""Get the other lead or deal that holds the chat of this record's number.

	doctype: "CRM Lead" or "CRM Deal".
	name: the record's name.
	"""
	number = _record_number(doctype, name, "read")
	if not number:
		return None
	elsewhere = _held_elsewhere(number, (doctype, name))
	if not elsewhere:
		return None
	profile, (held_doctype, held_name) = max(elsewhere.items(), key=lambda item: _last_message_at(item[0]))
	readable = frappe.has_permission(held_doctype, "read", held_name)
	return {
		"doctype": held_doctype,
		"name": held_name if readable else None,
		"title": title(held_doctype, held_name) if readable else None,
		"count": frappe.db.count("WA Message", {"to": profile}),
		"readable": readable,
	}


@frappe.whitelist(methods=["POST"])
def move_conversation_here(doctype: str, name: str) -> None:
	"""Move the chat of this record's number here from the lead or deal that holds it.

	doctype: "CRM Lead" or "CRM Deal".
	name: the record's name.
	"""
	number = _record_number(doctype, name, "write")
	elsewhere = _held_elsewhere(number, (doctype, name)) if number else {}
	movable = [p for p, held in elsewhere.items() if frappe.has_permission(held[0], "read", held[1])]
	if elsewhere and not movable:
		frappe.throw(_("This number's WhatsApp chat is on a record you cannot open."), frappe.PermissionError)
	for profile in movable:
		move(profile, doctype, name)


@frappe.whitelist(methods=["GET"])
def get_held_chats(doctype: str, name: str) -> list[dict]:
	"""Get the WhatsApp chats this lead or deal holds: where its replies can go.

	doctype: "CRM Lead" or "CRM Deal".
	name: the record's name.

	Returns up to 50 WA Profiles as `{name, phone_number}`. A chat that moved to another record,
	or that a number change let go, is not one of them, though its old messages still show here.
	"""
	if not _is_whatsapp_on(doctype, name, "read"):
		return []
	query, Link = crm_profile_links()
	Profile = frappe.qb.DocType("WA Profile")
	return (
		query.select(Profile.name, Profile.phone_number)
		.distinct()
		.where(Link.link_doctype == doctype)
		.where(Link.link_name == name)
		.orderby(Profile.name)
		.limit(HELD_CHATS_LIMIT)
	).run(as_dict=True)


def _record_number(doctype: str, name: str, ptype: str) -> str | None:
	if not _is_whatsapp_on(doctype, name, ptype):
		return None
	return frappe.db.get_value(doctype, name, "mobile_no")


def _is_whatsapp_on(doctype: str, name: str, ptype: str) -> bool:
	"""Throw unless the user may `ptype` the lead or deal; False when WhatsApp is not installed."""
	from crm.api.whatsapp import validate_access

	validate_access()
	if doctype not in HOLDER_DOCTYPES:
		frappe.throw(_("Only a lead or deal holds a WhatsApp chat."))
	frappe.has_permission(doctype, ptype, name, throw=True)
	return integrations_ui.is_whatsapp_installed()


def _held_elsewhere(number: str, record: tuple[str, str]) -> dict[str, tuple[str, str]]:
	"""Empty while the record holds any chat of the number: its composer can already send."""
	holders = {profile: holder(profile) for profile in crm_conversations(number)}
	if record in holders.values():
		return {}
	return {profile: held for profile, held in holders.items() if held}


def _last_message_at(profile: str) -> str:
	return str(frappe.db.get_value("WA Message", {"to": profile}, "creation", order_by="creation desc") or "")
