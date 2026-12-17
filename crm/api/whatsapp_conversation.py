"""A WhatsApp conversation (WA Profile) on a CRM account sits on at most one lead or deal: its holder."""

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import escape_html

from crm.api.generic_pages import get_url_to_page
from crm.utils import normalize_phone

HOLDER_DOCTYPES = ("CRM Lead", "CRM Deal")
MOVE_FLAG = "moving_whatsapp_conversation"


class ConversationHeldError(frappe.ValidationError):
	pass


def holder(profile: str) -> tuple[str, str] | None:
	"""A link to a deleted record holds nothing. Read for update: a plain read would miss a
	holder that a concurrent message from the same sender committed after this one's snapshot."""
	Link = frappe.qb.DocType("Dynamic Link")
	links = (
		frappe.qb.from_(Link)
		.select(Link.link_doctype, Link.link_name)
		.where(Link.parenttype == "WA Profile")
		.where(Link.parent == profile)
		.where(Link.link_doctype.isin(HOLDER_DOCTYPES))
		.orderby(Link.idx)
		.for_update()
	).run()
	return next(((doctype, name) for doctype, name in links if frappe.db.exists(doctype, name)), None)


def crm_conversations(phone_number: str) -> list[str]:
	Profile = frappe.qb.DocType("WA Profile")
	Account = frappe.qb.DocType("WA Account")
	return (
		frappe.qb.from_(Profile)
		.join(Account)
		.on(Profile.whatsapp_account == Account.name)
		.select(Profile.name)
		.where(Profile.phone_number == normalize_phone(phone_number))
		.where(Account.app == "crm")
	).run(pluck=True)


def conversations_on(doctype: str, docname: str) -> list[str]:
	query, Link = crm_profile_links()
	return (
		query.select(Link.parent)
		.distinct()
		.where(Link.link_doctype == doctype)
		.where(Link.link_name == docname)
	).run(pluck=True)


def crm_profile_links():
	"""The links of WA Profiles on CRM accounts, as a query to select from, and its Dynamic Link table."""
	Link = frappe.qb.DocType("Dynamic Link")
	Profile = frappe.qb.DocType("WA Profile")
	Account = frappe.qb.DocType("WA Account")
	query = (
		frappe.qb.from_(Link)
		.join(Profile)
		.on(Link.parent == Profile.name)
		.join(Account)
		.on(Profile.whatsapp_account == Account.name)
		.where(Link.parenttype == "WA Profile")
		.where(Account.app == "crm")
	)
	return query, Link


def move_conversations(from_doctype: str, from_name: str, to_doctype: str, to_name: str) -> None:
	for profile in conversations_on(from_doctype, from_name):
		move(profile, to_doctype, to_name)


def move(profile: str, doctype: str, docname: str) -> None:
	doc = _locked_profile(profile)
	target = (doctype, docname)
	doc.links = [
		link
		for link in doc.links
		if link.link_doctype not in HOLDER_DOCTYPES or (link.link_doctype, link.link_name) == target
	]
	if target not in _holder_links(doc):
		doc.append("links", {"link_doctype": doctype, "link_name": docname, "link_title": docname})
	doc.flags[MOVE_FLAG] = True
	doc.save(ignore_permissions=True)


def release(profile: str, doctype: str, docname: str) -> None:
	"""Replies stop landing on this record."""
	doc = _locked_profile(profile)
	doc.links = [link for link in doc.links if (link.link_doctype, link.link_name) != (doctype, docname)]
	doc.save(ignore_permissions=True)


def refuse_second_holder(doc: Document, method: str | None = None) -> None:
	"""WA Profile validate. The whatsapp app's send path appends links freely, so CRM refuses
	here. Only additions are refused: legacy profiles with several holders must still save."""
	if frappe.flags.in_patch or doc.flags.get(MOVE_FLAG) or not is_crm_account(doc.whatsapp_account):
		return
	before = doc.get_doc_before_save()
	held = _holder_links(before) if before else []
	if held and set(_holder_links(doc)) - set(held):
		frappe.throw(
			_(
				"This number's WhatsApp chat is on {0}. Move it to this record from its WhatsApp tab first."
			).format(describe(*held[0])),
			ConversationHeldError,
		)


def is_crm_account(account: str | None) -> bool:
	"""Another app's number is that app's business: CRM neither files its messages nor links its senders."""
	return bool(account) and frappe.get_cached_value("WA Account", account, "app") == "crm"


def describe(doctype: str, docname: str) -> str:
	if not frappe.has_permission(doctype, "read", docname):
		return _("a record you cannot open")
	record = _("deal {0}") if doctype == "CRM Deal" else _("lead {0}")
	return record.format(title(doctype, docname))


def record_link(doctype: str, docname: str) -> str:
	link = '<a href="{0}#whatsapp">{1}</a>'.format(
		escape_html(get_url_to_page(doctype, docname) or ""), escape_html(title(doctype, docname))
	)
	record = _("deal {0}") if doctype == "CRM Deal" else _("lead {0}")
	return record.format(link)


def title(doctype: str, docname: str) -> str:
	return frappe.db.get_value(doctype, docname, frappe.get_meta(doctype).title_field or "name") or docname


def _locked_profile(profile: str) -> Document:
	from whatsapp.whatsapp.doctype.wa_profile.wa_profile import lock_profile

	lock_profile(profile)
	return frappe.get_doc("WA Profile", profile)


def _holder_links(profile: Document) -> list[tuple[str, str]]:
	return [
		(link.link_doctype, link.link_name)
		for link in profile.links or []
		if link.link_doctype in HOLDER_DOCTYPES
	]
