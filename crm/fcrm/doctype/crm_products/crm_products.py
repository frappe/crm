# Copyright (c) 2025, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe.model.document import Document
from frappe.utils import flt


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


@frappe.whitelist()
def get_product_rate_details(product_code: str, deal: str | None = None) -> dict:
	"""Return a selectable product's rate, using only a deal the caller can read."""
	frappe.has_permission("CRM Product", "select", throw=True)
	if deal and frappe.db.exists("CRM Deal", deal):
		frappe.has_permission("CRM Deal", "read", deal, throw=True)
	product = (
		frappe.db.get_value("CRM Product", product_code, ["product_name", "standard_rate"], as_dict=True)
		or {}
	)
	rate = _contextual_rate(product_code, deal) or product.get("standard_rate")
	return {"product_name": product.get("product_name"), "rate": rate}


def _contextual_rate(product_code: str, deal: str | None):
	"""Rate from the linked ERPNext Item, priced in the deal's context."""
	if not frappe.get_meta("CRM Product").has_field("erpnext_item_code"):
		return None
	item_code = frappe.db.get_value("CRM Product", product_code, "erpnext_item_code")
	if not item_code:
		return None
	return get_deal_product_rate(item_code, deal)


def _resolve_price_list(customer: str | None):
	"""Customer's default price list, else the default selling price list."""
	if customer and frappe.db.exists("Customer", customer):
		from erpnext.accounts.party import get_default_price_list

		if pl := get_default_price_list(frappe.get_cached_doc("Customer", customer)):
			return pl
	return frappe.db.get_single_value("Selling Settings", "selling_price_list")


def get_deal_product_rate(item_code: str, deal: str | None = None):
	"""Resolve a deal line rate the way ERPNext prices a quotation line."""
	if not frappe.db.exists("DocType", "Item Price"):
		return None
	customer = frappe.db.get_value("CRM Deal", deal, "erpnext_customer") if deal else None
	price_list = _resolve_price_list(customer)
	if not price_list:
		return None
	from erpnext.stock.get_item_details import get_item_price

	pctx = frappe._dict(
		{
			"price_list": price_list,
			"customer": customer,
			"uom": frappe.db.get_value("Item", item_code, "stock_uom"),
			"transaction_date": frappe.utils.nowdate(),
		}
	)
	return _price_list_rate(get_item_price(pctx, item_code))


def _price_list_rate(rows):
	if not rows:
		return None
	row = rows[0]
	return row.price_list_rate if isinstance(row, dict) else row[1]


def create_product_details_script(doctype):
	name = "Product Details Script for " + doctype
	script = get_product_details_script(doctype)
	# Standard script is app-owned: keep it in sync with code on every migrate.
	if frappe.db.exists("CRM Form Script", name):
		if frappe.db.get_value("CRM Form Script", name, "script") != script:
			frappe.db.set_value("CRM Form Script", name, "script", script)
		return
	frappe.get_doc(
		{
			"doctype": "CRM Form Script",
			"name": name,
			"dt": doctype,
			"view": "Form",
			"script": script,
			"enabled": 1,
			"is_standard": 1,
		}
	).insert()


def get_product_details_script(doctype):
	doctype_class = "class " + doctype.replace(" ", "")

	return (
		doctype_class
		+ " {"
		+ """
  update_total() {
    let total = 0
    let total_qty = 0
    let net_total = 0
    let discount_applied = false

    this.doc.products.forEach((d) => {
      total += d.amount
      net_total += d.net_amount
      if (d.discount_percentage > 0) {
        discount_applied = true
      }
    })

    this.doc.total = total
    this.doc.net_total = net_total || total

    if (!net_total && discount_applied) {
      this.doc.net_total = net_total
    }
  }
}

class CRMProducts {
  products_add() {
    let row = this.doc.getRow('products')
    row.trigger('qty')
    this.doc.trigger('update_total')
  }

  products_remove() {
    this.doc.trigger('update_total')
  }

  async product_code(idx) {
    let row = this.doc.getRow('products', idx)
    let productCode = row.product_code

    let a = await call("crm.fcrm.doctype.crm_products.crm_products.get_product_rate_details", {
        product_code: productCode,
        deal: this.doc.name,
    })
    if (!a || row.product_code !== productCode) return

    row.product_name = a.product_name
    row.rate = a.rate ?? 0
    row.trigger("rate")
  }

  qty(idx) {
    let row = this.doc.getRow('products', idx)
    row.amount = row.qty * row.rate
    row.trigger('discount_percentage', idx)
  }

  rate() {
    let row = this.doc.getRow('products')
    row.amount = row.qty * row.rate
    row.trigger('discount_percentage')
  }

  discount_percentage(idx) {
    let row = this.doc.getRow('products', idx)
    if (!row.discount_percentage) {
      row.net_amount = row.amount
      row.discount_amount = 0
    }
    if (row.discount_percentage && row.amount) {
      row.discount_amount = (row.discount_percentage / 100) * row.amount
      row.net_amount = row.amount - row.discount_amount
    }
    this.doc.trigger('update_total')
  }
}"""
	)
