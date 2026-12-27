import datetime
import re

import frappe
from frappe import _

from crm.api.deal import creation, exchange_rate, products

DATE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")
# codes go into provider URLs
CURRENCY_PATTERN = re.compile(r"^[A-Za-z0-9]{2,10}$")


@frappe.whitelist(methods=["POST"])
def create_deal(doc: dict) -> str:
	"""Create a deal, and its contact and organization if new; return its name.

	Keys are CRM Deal field names. The main ones: `organization` or `organization_name` (with
	`website`, `territory`, `industry`, `annual_revenue`, `no_of_employees` for a new one),
	`contact` or the person's `first_name`, `last_name`, `email`, `mobile_no`, `salutation` and
	`gender`, and `status`, `deal_owner`, `deal_value`, `probability`, `expected_closure_date`.
	A contact with the same email or mobile number, and an organization with the same name,
	are linked instead of made again. Needs create access to CRM Deal, and the user's User
	Permissions must allow the records the deal links to.
	doc: the new deal's fields, as above.
	"""
	frappe.has_permission("CRM Deal", "create", throw=True)
	values = dict(doc)
	contact = values.get("contact") or get_or_create_contact(values)
	organization = values.pop("organization", None) or get_or_create_organization(values)

	deal = frappe.new_doc("CRM Deal")
	deal.update(
		{
			"organization": organization,
			"contacts": [{"contact": contact, "is_primary": 1}] if contact else [],
		}
	)
	deal.update(values)
	deal.insert()
	return deal.name


@frappe.whitelist(methods=["POST"])
def add_contact(deal: str, contact: str) -> bool:
	"""Link an existing contact to a deal; return True.

	Needs write access to the deal. When the contact becomes the deal's only contact and
	its WhatsApp chat is on another lead or deal, it fails unless the request also has
	`confirm_whatsapp_recipient_change=1`; the chat then moves to this deal.
	deal: the CRM Deal's name.
	contact: the Contact's name.
	"""
	deal_doc = get_deal_to_change(deal, _("Not allowed to add contact to Deal"))
	deal_doc.append("contacts", {"contact": contact})
	deal_doc.save()
	return True


@frappe.whitelist(methods=["POST"])
def remove_contact(deal: str, contact: str) -> bool:
	"""Unlink a contact from a deal; return True.

	Needs write access to the deal. When the deal has WhatsApp messages with the contact, or
	the next primary contact's chat is on another lead or deal, it fails unless the request
	also has `confirm_whatsapp_recipient_change=1`. The deal then stops getting the removed
	contact's replies.
	deal: the CRM Deal's name.
	contact: the Contact's name.
	"""
	deal_doc = get_deal_to_change(deal, _("Not allowed to remove contact from Deal"))
	deal_doc.contacts = [row for row in deal_doc.contacts if row.contact != contact]
	deal_doc.save()
	return True


@frappe.whitelist(methods=["POST"])
def set_primary_contact(deal: str, contact: str) -> bool:
	"""Make one of a deal's contacts its primary contact; return True.

	The deal takes the contact's email and mobile number, and that number's WhatsApp chat.
	Needs write access to the deal. When the deal has WhatsApp messages with the old number,
	or the chat is on another lead or deal, it fails unless the request also has
	`confirm_whatsapp_recipient_change=1`.
	deal: the CRM Deal's name.
	contact: the Contact's name; it must be linked to the deal.
	"""
	deal_doc = get_deal_to_change(deal, _("Not allowed to set primary contact for Deal"))
	deal_doc.set_primary_contact(contact)
	deal_doc.save()
	return True


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_product_rate_details(product_code: str, deal: str | None = None) -> dict:
	"""Return a product's product_name and rate for a deal's product row.

	The rate is the linked ERPNext item's price for the deal's customer when ERPNext prices
	it, else the product's standard_rate.
	product_code: the CRM Product's name.
	deal: the CRM Deal the row is on, if any; it picks the customer's price list.
	"""
	frappe.has_permission("CRM Product", "select", throw=True)
	# a deal still being created has a temporary name
	if deal and frappe.db.exists("CRM Deal", deal):
		frappe.has_permission("CRM Deal", "read", deal, throw=True)
	return products.get_rate_details(product_code, deal)


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_exchange_rate(from_currency: str, to_currency: str, date: str | None = None) -> float:
	"""Return how many `to_currency` one `from_currency` buys.

	The rate comes from the provider set in FCRM Settings and is cached per day. Fails when
	the provider has no rate for the pair.
	from_currency: a currency code, such as USD.
	to_currency: a currency code, such as INR.
	date: the day, as YYYY-MM-DD; default "latest", the latest rate.
	"""
	for code in (from_currency, to_currency):
		if not CURRENCY_PATTERN.fullmatch(code):
			frappe.throw(_("Invalid currency code: {0}").format(code), frappe.ValidationError)
	if date and date != "latest" and not (DATE_PATTERN.fullmatch(date) and is_real_date(date)):
		frappe.throw(_("Invalid date: {0}. Use YYYY-MM-DD.").format(date), frappe.ValidationError)
	return exchange_rate.get_rate(from_currency, to_currency, date or "latest")


def get_deal_to_change(deal: str, message: str):
	if not frappe.has_permission("CRM Deal", "write", deal):
		frappe.throw(message, frappe.PermissionError)
	return frappe.get_doc("CRM Deal", deal)


def get_or_create_contact(values: dict) -> str | None:
	if not any(values.get(key) for key in ("first_name", "last_name", "email", "mobile_no")):
		return None
	if contact := creation.contact_exists(values):
		return contact
	frappe.has_permission("Contact", "create", throw=True)
	return creation.create_contact(values)


def get_or_create_organization(values: dict) -> str | None:
	name = values.get("organization_name")
	if not name:
		return None
	if organization := frappe.db.exists("CRM Organization", {"organization_name": name}):
		return organization
	frappe.has_permission("CRM Organization", "create", throw=True)
	return creation.create_organization(values)


def is_real_date(date: str) -> bool:
	try:
		datetime.date.fromisoformat(date)
	except ValueError:
		return False
	return True
