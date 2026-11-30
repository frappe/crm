# Copyright (c) 2023, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe.model.document import Document

from crm.api.exchange_rate import get_exchange_rate


class CRMOrganization(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		address: DF.Link | None
		annual_revenue: DF.Currency
		company_description: DF.SmallText | None
		currency: DF.Link | None
		exchange_rate: DF.Float
		facebook: DF.Data | None
		industry: DF.Link | None
		linkedin: DF.Data | None
		no_of_employees: DF.Literal["1-10", "11-50", "51-200", "201-500", "501-1000", "1000+"]
		organization_logo: DF.AttachImage | None
		organization_name: DF.Data | None
		status: DF.Literal["Active", "Inactive"]
		territory: DF.Link | None
		twitter: DF.Data | None
		website: DF.Data | None
	# end: auto-generated types

	def validate(self):
		self.update_exchange_rate()

	def after_insert(self):
		# Auto-enrich a new Organization from its website (best-effort, background job).
		from crm.domain_enrichment.tasks import auto_enrich_on_create

		auto_enrich_on_create(self)

	def update_exchange_rate(self):
		if self.has_value_changed("currency") or not self.exchange_rate:
			system_currency = frappe.db.get_single_value("FCRM Settings", "currency") or "USD"
			exchange_rate = 1
			if self.currency and self.currency != system_currency:
				exchange_rate = get_exchange_rate(self.currency, system_currency)

			self.db_set("exchange_rate", exchange_rate)

	@staticmethod
	def default_list_data():
		columns = [
			{
				"label": "Organization",
				"type": "Data",
				"key": "organization_name",
				"width": "16rem",
			},
			{
				"label": "Website",
				"type": "Data",
				"key": "website",
				"width": "14rem",
			},
			{
				"label": "Industry",
				"type": "Link",
				"key": "industry",
				"options": "CRM Industry",
				"width": "14rem",
			},
			{
				"label": "Prospects",
				"type": "Int",
				"key": "prospects",
				"width": "8rem",
			},
			{
				"label": "Country",
				"type": "Data",
				"key": "country",
				"width": "12rem",
			},
			{
				"label": "Last Modified",
				"type": "Datetime",
				"key": "modified",
				"width": "8rem",
			},
		]
		rows = [
			"name",
			"organization_name",
			"organization_logo",
			"status",
			"website",
			"industry",
			"address",
			"prospects",
			"country",
			"modified",
		]
		return {"columns": columns, "rows": rows}

	@staticmethod
	def parse_list_data(data):
		"""Batch enrich organization rows with actual prospects count and country."""
		if not data:
			return data

		org_names = [d.get("name") for d in data if d.get("name")]
		if not org_names:
			return data

		# Batch query 1: Prospects count linked to each organization
		prospect_counts = dict(
			frappe.db.sql(
				"""
				SELECT 
					org_ref,
					COUNT(DISTINCT contact_name) as cnt
				FROM (
					SELECT dl.link_name as org_ref, c.name as contact_name
					FROM `tabDynamic Link` dl
					JOIN `tabContact` c ON c.name = dl.parent
					WHERE dl.link_doctype = 'CRM Organization'
					  AND dl.parenttype = 'Contact'
					  AND dl.link_name IN %(orgs)s
					UNION
					SELECT c.company_name as org_ref, c.name as contact_name
					FROM `tabContact` c
					WHERE c.company_name IN %(orgs)s
				) combined
				GROUP BY org_ref
				""",
				{"orgs": org_names},
			)
		)

		# Batch query 2: Country from linked Address via Dynamic Link
		address_countries = dict(
			frappe.db.sql(
				"""
				SELECT 
					dl.link_name as org_name,
					a.country
				FROM `tabDynamic Link` dl
				JOIN `tabAddress` a ON a.name = dl.parent
				WHERE dl.link_doctype = 'CRM Organization'
				  AND dl.parenttype = 'Address'
				  AND dl.link_name IN %(orgs)s
				  AND a.country IS NOT NULL AND a.country != ''
				ORDER BY a.is_primary_address DESC, a.modified DESC
				""",
				{"orgs": org_names},
			)
		)

		# Batch query 3: Direct address link on CRM Organization (if present)
		direct_addrs = [d.get("address") for d in data if d.get("address")]
		direct_countries = {}
		if direct_addrs:
			direct_countries = dict(
				frappe.db.sql(
					"""
					SELECT name, country FROM `tabAddress`
					WHERE name IN %(addrs)s AND country IS NOT NULL AND country != ''
					""",
					{"addrs": direct_addrs},
				)
			)

		for row in data:
			row_name = row.get("name")
			row["prospects"] = prospect_counts.get(row_name, 0)
			row["country"] = direct_countries.get(row.get("address")) or address_countries.get(row_name) or ""

		return data
