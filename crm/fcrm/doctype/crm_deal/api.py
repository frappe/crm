import frappe

from crm.api.deal import ui as deal_ui
from crm.api.deprecation import moved_to


@frappe.whitelist(methods=["GET", "POST"])
@moved_to(deal_ui.get_deal_contacts)
def get_deal_contacts(name: str):
	return deal_ui.get_deal_contacts(name)
