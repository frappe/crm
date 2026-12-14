from urllib.parse import urlencode

import frappe
from frappe import _
from frappe.utils import get_url_to_form, get_url_to_list

QUOTATION_LIST_FIELDS = ["name", "status", "grand_total", "currency", "transaction_date", "valid_till"]
QUOTATIONS_LIMIT = 100


# POST too: the deal page script asks it through page.call, which posts
@frappe.whitelist(methods=["GET", "POST"])
@frappe.read_only()
def get_customer_link(crm_deal: str) -> str:
	"""Return the URL of the ERPNext Customer made from a deal, or "".

	Asks the remote ERPNext site when the integration points to one.
	crm_deal: the CRM Deal's name.
	"""
	erpnext_settings.check_deal_permission(crm_deal)
	settings = erpnext_settings.get_enabled_settings()

	if not settings.is_erpnext_in_different_site:
		customer = erpnext_settings.get_local_customer(crm_deal)
		return get_url_to_form("Customer", customer) if customer else ""

	client = erpnext_settings.get_erpnext_site_client(settings)
	try:
		customer = client.get_list("Customer", filters={"crm_deal": crm_deal})
		customer = customer[0].get("name") if customer else None

		if not customer:
			customer = frappe.db.get_value("CRM Deal", crm_deal, "erpnext_customer")

		if customer:
			return f"{settings.erpnext_site_url}/app/customer/{customer}"
		return ""
	except Exception:
		erpnext_settings.log_and_throw(
			"Error while fetching customer in ERPNext, check error log for more details",
			f"Error while fetching customer in remote site: {settings.erpnext_site_url}",
		)


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_deal_quotations(crm_deal: str) -> list[dict]:
	"""Return the ERPNext Quotations of a deal, newest first, at most 100.

	Each row has name, status, grand_total, currency, transaction_date, valid_till and url.
	Empty when the integration is off or, on the same site, the user cannot read Quotations.
	crm_deal: the CRM Deal's name.
	"""
	settings = frappe.get_single("ERPNext CRM Settings")
	if not settings.enabled:
		return []
	# viewer must be able to read the deal AND read ERPNext Quotations (same gate as the tab)
	if not frappe.has_permission("CRM Deal", doc=crm_deal):
		frappe.throw(_("Not permitted"), frappe.PermissionError)
	if not settings.is_erpnext_in_different_site:
		return get_local_quotations(crm_deal)
	return get_remote_quotations(crm_deal, settings)


@frappe.whitelist(methods=["POST"])
def get_quotation_url(crm_deal: str, organization: str | None = None) -> str:
	"""Return the URL of a new ERPNext Quotation form, filled from the deal.

	For a remote ERPNext site, it first creates a Prospect there for the deal.
	crm_deal: the CRM Deal's name.
	organization: the deal's organization; optional, and it must match the deal's.
	"""
	erpnext_settings.check_deal_permission(crm_deal)
	organization = erpnext_settings.get_quotation_organization(crm_deal, organization)
	settings = erpnext_settings.get_enabled_settings()

	contact = erpnext_settings.get_primary_contact(crm_deal)
	address = erpnext_settings.get_organization_address(organization)
	address_name = address.get("name") if address else None

	if not settings.is_erpnext_in_different_site:
		customer = erpnext_settings.get_local_customer(crm_deal)
		base_url = f"{get_url_to_list('Quotation')}/new"
		quotation_to, party_name = ("Customer", customer) if customer else ("CRM Deal", crm_deal)
	else:
		base_url = f"{settings.get('erpnext_site_url')}/app/quotation/new"
		quotation_to = "Prospect"
		party_name = erpnext_settings.create_prospect_in_remote_site(crm_deal, settings)

	params = {
		"quotation_to": quotation_to,
		"crm_deal": crm_deal,
		"party_name": party_name,
		"company": settings.erpnext_company,
		"contact_person": contact,
		"customer_address": address_name,
	}
	query_string = urlencode({key: value for key, value in params.items() if value is not None})
	return f"{base_url}?{query_string}"


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def prefill_quotation_items(crm_deal: str) -> list[dict]:
	"""Return the deal's products as ERPNext Quotation items.

	Each row has item_code, qty, price_list_rate and discount_percentage; products with
	no ERPNext item are left out. Empty for an unknown deal.
	crm_deal: the CRM Deal's name.
	"""
	if not frappe.db.exists("CRM Deal", crm_deal):
		return []
	deal = frappe.get_doc("CRM Deal", crm_deal)
	deal.check_permission("read")
	items = []
	for row in deal.products:
		item_code = frappe.db.get_value("CRM Product", row.product_code, "erpnext_item_code")
		if not item_code:
			continue
		items.append(
			{
				"item_code": item_code,
				"qty": row.qty or 1,
				"price_list_rate": row.rate or 0,
				"discount_percentage": row.discount_percentage or 0,
			}
		)
	return items


@frappe.whitelist(methods=["POST"])
def check_customer_for_quotation(quotation: str) -> str | None:
	"""Return the Customer of the deal behind a quotation; create it if missing.

	Called when a Sales Order form opens from a CRM Deal quotation that has no customer yet.
	None when the quotation has no deal or the integration is off or remote.
	quotation: the ERPNext Quotation's name.
	"""
	frappe.has_permission("Quotation", "read", doc=quotation, throw=True)
	crm_deal = frappe.db.get_value("Quotation", quotation, "crm_deal")
	if not crm_deal:
		return None
	erpnext_settings.check_deal_permission(crm_deal)
	return erpnext_settings.check_customer_for_deal(crm_deal)


def get_local_quotations(crm_deal: str) -> list[dict]:
	if not frappe.has_permission("Quotation", ptype="read"):
		return []
	# get_list (not get_all) so per-document Quotation permissions are enforced.
	rows = frappe.get_list(
		"Quotation",
		filters={"crm_deal": crm_deal},
		fields=QUOTATION_LIST_FIELDS,
		order_by="modified desc",
		limit=QUOTATIONS_LIMIT,
	)
	for row in rows:
		row["url"] = get_url_to_form("Quotation", row["name"])
	return rows


def get_remote_quotations(crm_deal: str, settings) -> list[dict]:
	client = erpnext_settings.get_erpnext_site_client(settings)
	try:
		rows = client.get_list(
			"Quotation",
			filters={"crm_deal": crm_deal},
			fields=QUOTATION_LIST_FIELDS,
			order_by="modified desc",
			limit_page_length=QUOTATIONS_LIMIT,
		)
	except Exception:
		erpnext_settings.log_and_throw(
			"Error while fetching quotations in ERPNext, check error log for more details",
			f"Error while fetching quotations in remote site: {settings.erpnext_site_url}",
		)
	for row in rows:
		row["url"] = f"{settings.erpnext_site_url}/app/quotation/{row['name']}"
	return rows


# imported last: the ERPNext CRM Settings module keeps moved_to wrappers to the methods above
from crm.fcrm.doctype.erpnext_crm_settings import erpnext_crm_settings as erpnext_settings
