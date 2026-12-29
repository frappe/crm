# Copyright (c) 2024, Frappe and contributors
# For license information, please see license.txt

import json
from urllib.parse import urlencode

import frappe
from frappe import _
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields as _create_custom_fields
from frappe.custom.doctype.property_setter.property_setter import make_property_setter
from frappe.frappeclient import FrappeClient
from frappe.model.document import Document
<<<<<<< HEAD
from frappe.utils import get_url_to_form, get_url_to_list
=======
from frappe.utils.password import get_decrypted_password
>>>>>>> 48ce128 (fix(settings): send saved secrets only to the server they were saved for)

from crm.integrations.erpnext.deal_outcomes import status_type, sync_enabled


def _is_erpnext_installed():
	return "erpnext" in frappe.get_installed_apps()


def _log_and_throw(message: str, title: str | None = None):
	frappe.log_error(frappe.get_traceback(), title or message)
	frappe.throw(_(message))


<<<<<<< HEAD
def _get_enabled_settings():
=======
def log_site_error(title: str, site: str):
	"""Not frappe.log_error: it also keeps the request, which can have a new API Secret in it."""
	frappe.get_doc(doctype="Error Log", method=title, error=f"{site}\n{frappe.get_traceback()}").insert(
		ignore_permissions=True
	)


def get_enabled_settings():
>>>>>>> 9c7e676 (fix(integrations): keep secrets out of setup errors and show the cause)
	settings = frappe.get_single("ERPNext CRM Settings")
	if not settings.enabled:
		frappe.throw(_("ERPNext is not integrated with the CRM"))
	return settings


def _check_deal_permission(crm_deal: str):
	frappe.has_permission("CRM Deal", "read", doc=crm_deal, throw=True)


class ERPNextCRMSettings(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		from crm.fcrm.doctype.crm_product_sync_issue.crm_product_sync_issue import CRMProductSyncIssue

		api_key: DF.Data | None
		api_secret: DF.Password | None
		create_customer_on_status_change: DF.Check
		deal_status: DF.Link | None
		enabled: DF.Check
		erpnext_company: DF.Data | None
		erpnext_site_url: DF.Data | None
		is_erpnext_in_different_site: DF.Check
		sync_issues: DF.Table[CRMProductSyncIssue]
		sync_products: DF.Check
	# end: auto-generated types

	def validate(self):
		self.validate_secret_for_site()
		old = self.get_doc_before_save()
		was_active = bool(old and old.enabled and not old.is_erpnext_in_different_site)
		if self.enabled:
			self.validate_if_erpnext_installed()
			self.validate_deal_closure()
			self.add_quotation_to_option()
			self.create_custom_fields()
			self.create_crm_form_script()
			self.grant_item_access_to_sales_roles()
			if not was_active and not self.is_erpnext_in_different_site and self.sync_products:
				from crm.fcrm.doctype.crm_product.reconcile_job import enqueue_reconciliation

				enqueue_reconciliation()

	def validate_secret_for_site(self):
		"""Ask for the API Secret again when the site changes, so the saved one never goes to a new site."""
		site = normalize_site_url(self.erpnext_site_url)
		saved_site = normalize_site_url(
			frappe.db.get_single_value(self.doctype, "erpnext_site_url", cache=False)
		)
		if not site or site == saved_site:
			return
		if self.api_secret and not self.is_dummy_password(self.api_secret):
			return
		if get_decrypted_password(self.doctype, self.name, "api_secret", raise_exception=False):
			frappe.throw(_("Enter the API Secret again, because the ERPNext Site URL changed"))

	def validate_deal_closure(self):
		"""Require an outcome mapping before enabling automatic Deal closure."""
		if not sync_enabled(self):
			return
		if status_type(self.won_deal_status) != "Won" or status_type(self.lost_deal_status) != "Lost":
			frappe.throw(_("Select a Won stage and a Lost stage for automatic Deal closure."))
		if not self.default_deal_loss_reason or not frappe.db.exists(
			"CRM Lost Reason", self.default_deal_loss_reason
		):
			frappe.throw(_("Select a default loss reason for automatic Deal closure."))

	def validate_if_erpnext_installed(self):
		if not self.is_erpnext_in_different_site:
			if not _is_erpnext_installed():
				frappe.throw(_("ERPNext is not installed in the current site"))

	def add_quotation_to_option(self):
		if not self.is_erpnext_in_different_site:
			if not frappe.db.exists("Property Setter", {"name": "Quotation-quotation_to-link_filters"}):
				make_property_setter(
					doctype="Quotation",
					fieldname="quotation_to",
					property="link_filters",
					value='[["DocType","name","in", ["Customer", "Lead", "Prospect", "CRM Deal"]]]',
					property_type="JSON",
					validate_fields_for_doctype=False,
				)

	def create_custom_fields(self):
		if not self.is_erpnext_in_different_site:
			if not _is_erpnext_installed():
				frappe.throw(_("ERPNext is not installed in the current site"))
		else:
			self.create_custom_fields_in_remote_site()

		self.create_custom_fields_in_frappe_crm()

	def create_custom_fields_in_frappe_crm(self):
		custom_fields = {
			"CRM Deal": [
				{
					"fieldname": "erpnext_customer",
					"fieldtype": "Data",
					"label": "Customer in ERPNext",
					"insert_after": "lead_name",
				}
			],
			"CRM Product": [
				{
					"fieldname": "erpnext_item_code",
					"fieldtype": "Data",
					"label": "Item Code in ERPNext",
					"read_only": 1,
					"insert_after": "product_code",
				}
			],
		}
		if frappe.db.exists("DocType", "Item"):
			custom_fields["Item"] = [
				{
					"fieldname": "crm_product_code",
					"fieldtype": "Data",
					"label": "CRM Product",
					"read_only": 1,
					"no_copy": 1,
					"insert_after": "item_code",
				}
			]
		if frappe.db.exists("DocType", "Quotation"):
			custom_fields["Quotation"] = [
				{
					"fieldname": "crm_deal",
					"fieldtype": "Data",
					"label": "Frappe CRM Deal",
					"read_only": 1,
					"insert_after": "party_name",
				}
			]
		if frappe.db.exists("DocType", "Customer"):
			custom_fields["Customer"] = [
				{
					"fieldname": "crm_deal",
					"fieldtype": "Data",
					"label": "Frappe CRM Deal",
					"read_only": 1,
					"insert_after": "prospect_name",
				}
			]
		_create_custom_fields(custom_fields, ignore_validate=True)

	def create_custom_fields_in_remote_site(self):
		client = get_erpnext_site_client(self)
		try:
			client.post_api("erpnext.crm.frappe_crm_api.create_custom_fields_for_frappe_crm")
		except Exception:
			log_site_error("Could not create custom fields on remote ERPNext site", self.erpnext_site_url)
			frappe.msgprint(
				_(
					"Could not create the Frappe CRM custom fields on {0} automatically. "
					"If it is running the latest ERPNext, enable <b>Frappe CRM Data Synchronization</b> "
					"in its CRM Settings, Otherwise check the Error Log."
				).format(self.erpnext_site_url),
				title=_("ERPNext custom fields not created"),
				indicator="orange",
			)

	def grant_item_access_to_sales_roles(self):
		if self.is_erpnext_in_different_site:
			return
		if not frappe.db.exists("DocType", "Item"):
			return
		from frappe.permissions import add_permission, update_permission_property

		for role in ("Sales User", "Sales Manager"):
			if frappe.db.exists("Custom DocPerm", {"parent": "Item", "role": role, "permlevel": 0}):
				continue
			add_permission("Item", role, 0, "write")
			for prop in ("create", "delete", "share", "print", "report", "export"):
				update_permission_property("Item", role, 0, prop, 1)

	def create_crm_form_script(self):
		if not frappe.db.exists("CRM Form Script", "Create Quotation from CRM Deal"):
			script = get_crm_form_script()
			frappe.get_doc(
				{
					"doctype": "CRM Form Script",
					"name": "Create Quotation from CRM Deal",
					"dt": "CRM Deal",
					"view": "Form",
					"script": script,
					"enabled": 1,
					"is_standard": 1,
				}
			).insert()

	@frappe.whitelist(methods=["POST"])
	def reset_erpnext_form_script(self):
		"""Restore the quotation script only for users allowed to edit form scripts."""
		frappe.only_for("System Manager")
		frappe.has_permission("CRM Form Script", "write", throw=True)
		try:
			if frappe.db.exists("CRM Form Script", "Create Quotation from CRM Deal"):
				script = get_crm_form_script()
				frappe.db.set_value("CRM Form Script", "Create Quotation from CRM Deal", "script", script)
				return True
			return False
		except Exception:
			frappe.log_error(frappe.get_traceback(), "Error while resetting form script")
			return False

	@frappe.whitelist()
	def get_external_companies(self):
		if not self.erpnext_site_url or not self.api_key or not self.api_secret:
			return []
		self.validate_secret_for_site()
		try:
			return get_erpnext_site_client(self).get_list("Company", fields=["company_name"])
		except Exception:
			log_site_error("Could not get the companies of the remote ERPNext site", self.erpnext_site_url)
			frappe.throw(
				_("Could not get the companies from {0}. Check the Error Log.").format(self.erpnext_site_url)
			)

	@frappe.whitelist()
	def is_erpnext_installed(self):
		return _is_erpnext_installed()

	@frappe.whitelist()
	def run_product_sync(self):
		if not self.enabled or self.is_erpnext_in_different_site:
			frappe.throw(_("ERPNext integration must be enabled on the same site"))
		from crm.fcrm.doctype.crm_product.reconcile_job import enqueue_reconciliation

		enqueue_reconciliation()
		return True


@frappe.whitelist()
def get_open_sync_issues():
	if not frappe.has_permission("CRM Product", "read"):
		return []
	settings = frappe.get_single("ERPNext CRM Settings")
	return [
		{
			"name": issue.name,
			"product": issue.product,
			"kind": issue.kind,
			"detail": issue.detail,
			"detected_on": issue.detected_on,
		}
		for issue in settings.sync_issues
		if not issue.dismissed
	]


@frappe.whitelist()
def dismiss_sync_issue(issue_name: str):
	settings = frappe.get_single("ERPNext CRM Settings")
	for issue in settings.sync_issues:
		if issue.name == issue_name:
			issue.dismissed = 1
			settings.save()
			return True
	return False


@frappe.whitelist()
def get_product_sync_status():
	if not frappe.has_permission("CRM Product", "read"):
		return {}
	return {
		"products": _get_products(),
		"items": _get_synced_items(),
		"failed": get_open_sync_issues(),
		"unsynced": _get_unsynced_counts(),
	}


def _get_unsynced_counts():
	settings = frappe.get_single("ERPNext CRM Settings")
	items = _count_linked("Item", "crm_product_code", is_set=False) if _can_read_items() else 0
	return {
		"items": items,
		"products": frappe.db.count("CRM Product", filters={"erpnext_item_code": ["is", "not set"]}),
		"sync_products": bool(settings.sync_products),
	}


def _get_products():
	rows = frappe.get_all(
		"CRM Product",
		fields=["name", "product_code", "product_name", "erpnext_item_code"],
		limit=20,
		order_by="modified desc",
	)
	_set_product_item_groups(rows)
	return {
		"count": frappe.db.count("CRM Product"),
		"rows": rows,
	}


def _get_synced_items():
	if not _can_read_items():
		return {"count": 0, "rows": []}
	return {
		"count": _count_linked("Item", "crm_product_code"),
		"rows": frappe.get_all(
			"Item",
			fields=["name", "item_code", "item_name", "item_group", "crm_product_code"],
			filters={"crm_product_code": ["is", "set"]},
			limit=20,
			order_by="modified desc",
		),
	}


def _set_product_item_groups(rows):
	item_codes = [row.erpnext_item_code for row in rows if row.erpnext_item_code]
	if not item_codes or not _can_read_items():
		return
	item_groups = frappe.get_all(
		"Item",
		fields=["name", "item_group"],
		filters={"name": ["in", item_codes]},
	)
	item_groups = {row.name: row.item_group for row in item_groups}
	for row in rows:
		row["item_group"] = item_groups.get(row.erpnext_item_code)


def _count_linked(doctype: str, fieldname: str, is_set: bool = True):
	if not frappe.db.has_column(doctype, fieldname):
		return 0
	operator = "set" if is_set else "not set"
	return frappe.db.count(doctype, filters={fieldname: ["is", operator]})


def _can_read_items():
	return frappe.db.exists("DocType", "Item") and frappe.has_permission("Item", "read")


def normalize_site_url(url: str | None) -> str:
	return (url or "").strip().rstrip("/")


def get_erpnext_site_client(erpnext_crm_settings):
	site_url = erpnext_crm_settings.erpnext_site_url
	api_key = erpnext_crm_settings.api_key
	api_secret = erpnext_crm_settings.get_password("api_secret", raise_exception=False)

	return FrappeClient(site_url, api_key=api_key, api_secret=api_secret)


def get_local_customer(crm_deal: str):
	customer = frappe.db.exists("Customer", {"crm_deal": crm_deal})
	if not customer:
		customer = frappe.db.get_value("CRM Deal", crm_deal, "erpnext_customer")
	return customer


@frappe.whitelist()
def get_customer_link(crm_deal: str):
	_check_deal_permission(crm_deal)
	erpnext_crm_settings = _get_enabled_settings()

	if not erpnext_crm_settings.is_erpnext_in_different_site:
		customer = get_local_customer(crm_deal)
		return get_url_to_form("Customer", customer) if customer else ""

	client = get_erpnext_site_client(erpnext_crm_settings)
	try:
		customer = client.get_list("Customer", filters={"crm_deal": crm_deal})
		customer = customer[0].get("name") if customer else None

		if not customer:
			customer = frappe.db.get_value("CRM Deal", crm_deal, "erpnext_customer")

		if customer:
			return f"{erpnext_crm_settings.erpnext_site_url}/app/customer/{customer}"
		return ""
	except Exception:
		_log_and_throw(
			"Error while fetching customer in ERPNext, check error log for more details",
			f"Error while fetching customer in remote site: {erpnext_crm_settings.erpnext_site_url}",
		)


def _quotation_permission(ptype: str) -> bool:
	"""Integration on and, same-site, the user holds `ptype` on ERPNext Quotation (remote is API-key governed)."""
	settings = frappe.get_single("ERPNext CRM Settings")
	if not settings.enabled:
		return False
	if settings.is_erpnext_in_different_site:
		return True
	return bool(frappe.has_permission("Quotation", ptype=ptype))


@frappe.whitelist()
def can_view_quotations():
	"""Tab gate: whoever can READ ERPNext Quotations sees the deal Quotations tab."""
	return _quotation_permission("read")


@frappe.whitelist()
def can_create_quotations():
	"""Create Quotation action gate: whoever can CREATE ERPNext Quotations sees the button."""
	return _quotation_permission("create")


QUOTATION_LIST_FIELDS = ["name", "status", "grand_total", "currency", "transaction_date", "valid_till"]


@frappe.whitelist()
def get_deal_quotations(crm_deal: str):
	"""ERPNext Quotations linked to a deal, for the deal's Quotations tab."""
	if not isinstance(crm_deal, str):
		frappe.throw(_("Invalid deal"), frappe.ValidationError)
	settings = frappe.get_single("ERPNext CRM Settings")
	if not settings.enabled:
		return []
	# viewer must be able to read the deal AND read ERPNext Quotations (same gate as the tab)
	if not frappe.has_permission("CRM Deal", doc=crm_deal):
		frappe.throw(_("Not permitted"), frappe.PermissionError)
	if not settings.is_erpnext_in_different_site and not frappe.has_permission("Quotation", ptype="read"):
		return []

	if not settings.is_erpnext_in_different_site:
		# get_list (not get_all) so per-document Quotation permissions are enforced.
		rows = frappe.get_list(
			"Quotation",
			filters={"crm_deal": crm_deal},
			fields=QUOTATION_LIST_FIELDS,
			order_by="modified desc",
			limit_page_length=0,
		)
		for row in rows:
			row["url"] = get_url_to_form("Quotation", row["name"])
		return rows

	client = get_erpnext_site_client(settings)
	try:
		rows = client.get_list(
			"Quotation",
			filters={"crm_deal": crm_deal},
			fields=QUOTATION_LIST_FIELDS,
			order_by="modified desc",
			limit_page_length=0,
		)
	except Exception:
		_log_and_throw(
			"Error while fetching quotations in ERPNext, check error log for more details",
			f"Error while fetching quotations in remote site: {settings.erpnext_site_url}",
		)
	for row in rows:
		row["url"] = f"{settings.erpnext_site_url}/app/quotation/{row['name']}"
	return rows


def notify_deal_quotation_change(doc, method=None):
	"""Push a realtime event so an open deal's Quotations tab refreshes live (same-site)."""
	crm_deal = doc.get("crm_deal")
	if crm_deal:
		frappe.publish_realtime(
			"crm_quotation_update",
			{"crm_deal": crm_deal},
			doctype="CRM Deal",
			docname=crm_deal,
			after_commit=True,
		)


@frappe.whitelist()
def get_quotation_url(crm_deal: str, organization: str | None = None):
	_check_deal_permission(crm_deal)
	organization = _get_quotation_organization(crm_deal, organization)
	erpnext_crm_settings = _get_enabled_settings()

	contact = get_primary_contact(crm_deal)
	address = get_organization_address(organization)
	address_name = address.get("name") if address else None

	if not erpnext_crm_settings.is_erpnext_in_different_site:
		customer = get_local_customer(crm_deal)
		base_url = f"{get_url_to_list('Quotation')}/new"
		params = {
			"quotation_to": "Customer" if customer else "CRM Deal",
			"crm_deal": crm_deal,
			"party_name": customer or crm_deal,
			"company": erpnext_crm_settings.erpnext_company,
			"contact_person": contact,
			"customer_address": address_name,
		}
	else:
		site_url = erpnext_crm_settings.get("erpnext_site_url")
		base_url = f"{site_url}/app/quotation/new"
		prospect = create_prospect_in_remote_site(crm_deal, erpnext_crm_settings)
		params = {
			"quotation_to": "Prospect",
			"crm_deal": crm_deal,
			"party_name": prospect,
			"company": erpnext_crm_settings.erpnext_company,
			"contact_person": contact,
			"customer_address": address_name,
		}

	# Filter out None values and build query string
	query_string = urlencode({key: value for key, value in params.items() if value is not None})

	return f"{base_url}?{query_string}"


def _get_quotation_organization(crm_deal: str, organization: str | None = None):
	deal_organization = frappe.db.get_value("CRM Deal", crm_deal, "organization")
	if organization and organization != deal_organization:
		frappe.throw(_("Organization does not match the CRM Deal"), frappe.PermissionError)
	return deal_organization


def create_prospect_in_remote_site(crm_deal, erpnext_crm_settings):
	try:
		client = get_erpnext_site_client(erpnext_crm_settings)
		doc = frappe.get_cached_doc("CRM Deal", crm_deal)
		contacts = get_contacts(doc)
		address = get_organization_address(doc.organization) or None

		if address and not isinstance(address, dict):
			address = address.as_dict()

		return client.post_api(
			"erpnext.crm.frappe_crm_api.create_prospect_against_crm_deal",
			{
				"organization": doc.organization,
				"lead_name": doc.lead_name,
				"no_of_employees": doc.no_of_employees,
				"deal_owner": doc.deal_owner,
				"crm_deal": doc.name,
				"territory": doc.territory,
				"industry": doc.industry,
				"website": doc.website,
				"annual_revenue": doc.annual_revenue,
				"contacts": json.dumps(contacts) if contacts else None,
				"erpnext_company": erpnext_crm_settings.erpnext_company,
				"address": json.dumps(address) if address else None,
			},
		)
	except Exception:
		_log_and_throw(
			"Error while creating prospect in ERPNext, check error log for more details",
			f"Error while creating prospect in remote site: {erpnext_crm_settings.erpnext_site_url}",
		)


@frappe.whitelist()
def prefill_quotation_items(crm_deal: str):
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


def get_primary_contact(crm_deal):
	doc = frappe.get_cached_doc("CRM Deal", crm_deal)
	for c in doc.contacts:
		if c.is_primary:
			return c.contact
	return None


def get_contacts(doc):
	return [
		{
			"contact": c.contact,
			"full_name": c.full_name,
			"email": c.email,
			"mobile_no": c.mobile_no,
			"gender": c.gender,
			"is_primary": c.is_primary,
		}
		for c in doc.contacts
	]


def get_organization_address(organization: str | None = None):
	"""Return an organization's address only when both records are readable."""
	if not organization:
		return None
	frappe.has_permission("CRM Organization", "read", doc=organization, throw=True)
	address = frappe.db.get_value("CRM Organization", organization, "address")
	address = frappe.get_cached_doc("Address", address) if address else None
	if not address:
		return None
	address.check_permission("read")
	return _get_address_details(address)


def _get_address_details(address):
	return {
		"name": address.name,
		"address_title": address.address_title,
		"address_type": address.address_type,
		"address_line1": address.address_line1,
		"address_line2": address.address_line2,
		"city": address.city,
		"county": address.county,
		"state": address.state,
		"country": address.country,
		"pincode": address.pincode,
	}


def create_customer_in_erpnext(doc, method):
	erpnext_crm_settings = frappe.get_single("ERPNext CRM Settings")
	if (
		doc.flags.skip_erpnext_customer
		or not erpnext_crm_settings.enabled
		or not erpnext_crm_settings.create_customer_on_status_change
		or doc.status != erpnext_crm_settings.deal_status
	):
		return

	create_customer_from_deal(doc, erpnext_crm_settings)


def create_customer_on_sales_order(doc, method):
	if doc.customer:
		return

	crm_deal = get_deal_from_sales_order(doc)
	customer = check_customer_for_deal(crm_deal) if crm_deal else None
	if customer:
		doc.customer = customer


def drop_unlinked_deal_contact(doc, method):
	"""Clear a contact copied from a deal's quotation when ERPNext would refuse it for the customer."""
	if not doc.is_new() or not doc.customer or not doc.contact_person:
		return
	quotations = {item.get("prevdoc_docname") for item in doc.items if item.get("prevdoc_docname")}
	if not quotations or not is_deal_quotation_contact(quotations, doc.contact_person):
		return
	link = {"parenttype": "Contact", "link_doctype": "Customer", "link_name": doc.customer}
	if not frappe.db.exists("Dynamic Link", {**link, "parent": doc.contact_person}):
		for field in ("person", "display", "email", "mobile", "phone"):
			doc.set(f"contact_{field}", None)


def is_deal_quotation_contact(quotations: set[str], contact: str) -> bool:
	filters = {"name": ("in", list(quotations)), "quotation_to": "CRM Deal", "contact_person": contact}
	return bool(frappe.db.exists("Quotation", filters))


def check_customer_for_deal(crm_deal: str):
	"""Return the ERPNext Customer for the deal and create it if it doesn't exist"""
	erpnext_crm_settings = frappe.get_single("ERPNext CRM Settings")
	if not erpnext_crm_settings.enabled or erpnext_crm_settings.is_erpnext_in_different_site:
		return None
	if not crm_deal or not frappe.db.exists("CRM Deal", crm_deal):
		return None

	customer = get_local_customer(crm_deal)
	if not customer:
		customer = create_customer_from_deal(
			frappe.get_cached_doc("CRM Deal", crm_deal), erpnext_crm_settings
		)
	return customer


@frappe.whitelist()
def check_customer_for_quotation(quotation: str):
	"""Create/fetch the Customer for the CRM Deal behind a quotation. Called when a
	Sales Order form is opened from a CRM Deal quotation that has no customer yet.
	"""
	frappe.has_permission("Quotation", "read", doc=quotation, throw=True)
	crm_deal = frappe.db.get_value("Quotation", quotation, "crm_deal")
	if not crm_deal:
		return None
	_check_deal_permission(crm_deal)
	return check_customer_for_deal(crm_deal)


def get_deal_from_sales_order(doc):
	for item in doc.items:
		quotation = item.get("prevdoc_docname")
		if quotation:
			crm_deal = frappe.db.get_value("Quotation", quotation, "crm_deal")
			if crm_deal:
				return crm_deal
	return None


def create_customer_from_deal(doc, erpnext_crm_settings):
	contacts = get_contacts(doc)
	address = get_organization_address(doc.organization)

	if doc.organization:
		customer_title = doc.organization
		customer_type = "Company"
	else:
		primary_contact = next((c for c in contacts if c.get("is_primary")), None)
		customer_title = (primary_contact or {}).get("full_name") or doc.lead_name
		if not customer_title:
			frappe.throw(_("Organization or a primary Contact is required to create a customer"))
		customer_type = "Individual"

	customer_data = {
		"customer_name": customer_title,
		"customer_type": customer_type,
		"territory": doc.territory,
		"default_currency": doc.currency,
		"industry": doc.industry,
		"website": doc.website,
		"crm_deal": doc.name,
		"contacts": json.dumps(contacts),
		"address": json.dumps(address) if address else None,
	}

	try:
		if not erpnext_crm_settings.is_erpnext_in_different_site:
			try:
				from erpnext.crm.frappe_crm_api import create_customer
			except ImportError:
				frappe.throw(_("ERPNext is not installed in the current site"))

			if doc.territory and not frappe.db.exists("Territory", doc.territory):
				customer_data["territory"] = ""

			if doc.industry and not frappe.db.exists("Industry Type", doc.industry):
				customer_data["industry"] = ""

			customer_name = create_customer(customer_data)
		else:
			client = get_erpnext_site_client(erpnext_crm_settings)

			if doc.territory and not client.get_list("Territory", filters={"name": doc.territory}):
				customer_data["territory"] = ""

			if doc.industry and not client.get_list("Industry Type", filters={"name": doc.industry}):
				customer_data["industry"] = ""

			customer_name = client.post_api("erpnext.crm.frappe_crm_api.create_customer", customer_data)

		if not customer_name:
			_log_and_throw(
				"Error while creating customer in ERPNext, check error log for more details",
				f"Error while creating customer in ERPNext for CRM Deal: {doc.name}",
			)
	except (frappe.ValidationError, frappe.PermissionError):
		raise
	except Exception:
		_log_and_throw("Error while creating customer in ERPNext, check error log for more details")

	if customer_name:
		frappe.db.set_value("CRM Deal", doc.name, "erpnext_customer", customer_name)
		frappe.publish_realtime("crm_customer_created", user=frappe.session.user)

	return customer_name


@frappe.whitelist()
def get_crm_form_script():
	return """class CRMDeal {
	onLoad() {
		if (this.doc.__newDocument) return
		call(
			"frappe.client.get_single_value",
			{
				doctype: "ERPNext CRM Settings",
				field: "enabled"
			}
		).then((enabled) => {
			if (enabled) this.doc.trigger('setActions')
		})
	}
	setActions() {
		// Create Quotation button, only for users who can create ERPNext Quotations
		call("crm.fcrm.doctype.erpnext_crm_settings.erpnext_crm_settings.can_create_quotations").then((canCreate) => {
			if (!canCreate) return
			this.actions.push({
				label: __("Create Quotation"),
				onClick: () => {
					call(
						"crm.fcrm.doctype.erpnext_crm_settings.erpnext_crm_settings.get_quotation_url",
						{
							crm_deal: this.doc.name,
							organization: this.doc.organization
						}
					).then((quotation_url) => {
						if (quotation_url) {
							window.open(quotation_url, '_blank');
						} else {
							toast.error("Error while creating quotation in ERPNext");
						}
					}).catch((e) => {
						toast.error(e.messages[0] || "Error while creating quotation in ERPNext. Check error log in ERPNext for more details");
					});
				}
			})
		})

		// Add View Customer Button
		call("crm.fcrm.doctype.erpnext_crm_settings.erpnext_crm_settings.get_customer_link", {
			crm_deal: this.doc.name
		}).then((customer_url) => {
			if (customer_url) {
				this.actions.push({
					label: __("View Customer"),
					onClick: () => window.open(customer_url, '_blank')
				});
			}
		}).catch((e) => {
			toast.error(e.messages[0] || "Error while fetching customer link from ERPNext. Check error log in ERPNext for more details");
		});
	}
}
"""
