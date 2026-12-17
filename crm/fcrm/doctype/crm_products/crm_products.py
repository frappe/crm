# Copyright (c) 2025, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe.model.document import Document
from frappe.utils import flt

from crm.api import deal as deal_api
from crm.api.deal.products import get_deal_product_rate  # released import path
from crm.api.deprecation import moved_to


class CRMProducts(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		amount: DF.Currency
		discount_amount: DF.Currency
		discount_percentage: DF.Percent
		net_amount: DF.Currency
		parent: DF.Data
		parentfield: DF.Data
		parenttype: DF.Data
		product_code: DF.Link | None
		product_name: DF.Data
		qty: DF.Float
		rate: DF.Currency
	# end: auto-generated types

	def set_amounts(self):
		"""Amount, discount and net amount from qty, rate and discount percentage."""
		self.amount = flt(flt(self.qty) * flt(self.rate), self.precision("amount"))
		self.discount_amount = flt(
			flt(self.discount_percentage) / 100 * self.amount, self.precision("discount_amount")
		)
		self.net_amount = flt(self.amount - self.discount_amount, self.precision("net_amount"))


def set_product_totals(doc: Document):
	"""Set each product row's amounts and the parent's `total` and `net_total` from them."""
	for row in doc.products:
		row.set_amounts()
	doc.total = flt(sum(row.amount for row in doc.products), doc.precision("total"))
	doc.net_total = flt(sum(row.net_amount for row in doc.products), doc.precision("net_total"))


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(deal_api.get_product_rate_details)
def get_product_rate_details(product_code: str, deal: str | None = None) -> dict:
	return deal_api.get_product_rate_details(product_code, deal)
