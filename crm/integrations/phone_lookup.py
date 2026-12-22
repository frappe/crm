import frappe
from frappe.query_builder import Order
from pypika.functions import Replace

from crm.utils import normalize_phone, phone_search_digits


def find_contact_lead_or_deal_from_number(number: str):
	"""Name and doctype of the best match whatever the user can read, or (None, None).
	For server-side linking only, never return it to the user."""
	return _name_and_doctype(_first_match(number))


def find_lead_or_deal_from_number(number: str):
	"""As `find_contact_lead_or_deal_from_number`, skipping Contacts."""
	return _name_and_doctype(next((m for m in find_by_phone(number) if m["doctype"] != "Contact"), None))


def find_contact_by_phone_number(phone_number: str, readable_only: bool = False) -> dict:
	"""The Contact, Lead or Deal with this phone number, shaped for telephony.

	Returns {name, full_name, image, mobile_no}, plus lead or deal when the match is one;
	with no match, only mobile_no. Without `readable_only` it ignores permissions:
	for server-side linking only, never return that to the user.
	"""
	return _contact_shape(_first_match(phone_number, readable_only), phone_number)


def _name_and_doctype(match: dict | None):
	if not match:
		return None, None
	return match["docname"], match["doctype"]


def _contact_shape(match: dict | None, phone_number: str) -> dict:
	if not match:
		return {"mobile_no": phone_number}

	result = {
		"name": match["contact"] or match["docname"],
		"full_name": match["title"],
		"image": match["image"],
		"mobile_no": match["matching_phone"],
	}
	if match["doctype"] == "CRM Lead":
		result["lead"] = match["docname"]
	elif match["doctype"] == "CRM Deal":
		result["deal"] = match["docname"]
	return result


def _first_match(phone_number: str, readable_only: bool = False) -> dict | None:
	matches = find_by_phone(phone_number)
	if readable_only:
		matches = (m for m in matches if frappe.has_permission(m["doctype"], "read", m["docname"]))
	return next(iter(matches), None)


def find_by_phone(phone_number: str) -> list[dict]:
	"""Every Deal, open Lead and Contact whose phone is the given number in any format:
	deals first, then leads, then contacts, most recently modified first within each.

	Each match carries doctype, docname, title, image and matching_phone. A deal is
	found through its primary contact, and the match names that contact too.

	Not permission-filtered: a caller exposing this over HTTP must check access itself.
	"""
	target = normalize_phone(phone_number)
	digits = phone_search_digits(phone_number)
	if not target or not digits:
		return []

	deals, leads, contacts = [], [], []
	seen = set()

	def add(bucket: list, doctype: str, docname: str, **fields):
		if (doctype, docname) in seen:
			return
		seen.add((doctype, docname))
		bucket.append({"doctype": doctype, "docname": docname, "contact": None, "image": None, **fields})

	for contact in get_contacts_with_digits(digits):
		if normalize_phone(contact.matched_phone) != target:
			continue
		fields = dict(title=contact.full_name, image=contact.image, matching_phone=contact.matched_phone)
		deal = frappe.db.get_value("CRM Contacts", {"contact": contact.name, "is_primary": 1}, "parent")
		if deal:
			add(deals, "CRM Deal", deal, contact=contact.name, **fields)
		add(contacts, "Contact", contact.name, **fields)

	for lead in get_leads_with_digits(digits):
		matching_phone = next(
			(number for number in (lead.mobile_no, lead.phone) if normalize_phone(number) == target),
			None,
		)
		if matching_phone:
			add(
				leads,
				"CRM Lead",
				lead.name,
				title=lead.lead_name,
				image=lead.image,
				matching_phone=matching_phone,
			)

	return deals + leads + contacts


def _digits_only(column):
	return Replace(Replace(Replace(Replace(Replace(column, " ", ""), "-", ""), "(", ""), ")", ""), "+", "")


def get_contacts_with_digits(digits: str) -> list:
	"""Contacts whose primary mobile or any listed phone contains the digits. A contact's
	extra numbers live in the Contact Phone rows, so a secondary number still resolves."""
	Contact = frappe.qb.DocType("Contact")
	ContactPhone = frappe.qb.DocType("Contact Phone")
	pattern = f"%{digits}%"

	by_row = (
		frappe.qb.from_(ContactPhone)
		.join(Contact)
		.on(ContactPhone.parent == Contact.name)
		.select(Contact.name, Contact.full_name, Contact.image, ContactPhone.phone.as_("matched_phone"))
		.where(ContactPhone.parenttype == "Contact")
		.where(_digits_only(ContactPhone.phone).like(pattern))
		.orderby(Contact.modified, order=Order.desc)
	).run(as_dict=True)

	by_mobile = (
		frappe.qb.from_(Contact)
		.select(Contact.name, Contact.full_name, Contact.image, Contact.mobile_no.as_("matched_phone"))
		.where(_digits_only(Contact.mobile_no).like(pattern))
		.orderby(Contact.modified, order=Order.desc)
	).run(as_dict=True)

	return by_row + by_mobile


def get_leads_with_digits(digits: str, open_only: bool = True, limit: int | None = None) -> list:
	"""Leads whose mobile or phone contains the digits, newest first; with `open_only`, not
	converted ones."""
	Lead = frappe.qb.DocType("CRM Lead")
	pattern = f"%{digits}%"
	query = (
		frappe.qb.from_(Lead)
		.select(Lead.name, Lead.lead_name, Lead.image, Lead.mobile_no, Lead.phone)
		.where(_digits_only(Lead.mobile_no).like(pattern) | _digits_only(Lead.phone).like(pattern))
		.orderby(Lead.modified, order=Order.desc)
	)
	if open_only:
		query = query.where(Lead.converted == 0)
	if limit:
		query = query.limit(limit)
	return query.run(as_dict=True)
