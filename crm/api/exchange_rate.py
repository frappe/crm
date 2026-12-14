import frappe

from crm.api import deal
from crm.api.deprecation import moved_to


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(deal.get_exchange_rate)
def get_exchange_rate(from_currency: str, to_currency: str, date: str | None = None):
	return deal.get_exchange_rate(from_currency, to_currency, date)
