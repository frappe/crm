import frappe
from frappe.desk.doctype.custom_sidebar.address import SidebarAddress
from frappe.desk.doctype.custom_sidebar.custom_sidebar import arrangement_of, write_layer
from frappe.desk.doctype.sidebar.sidebar import item_key

from crm.fcrm.sidebar import SIDEBAR

INBOX = "inbox"


def execute():
	"""Put the shipped Inbox row right after Dashboard in every stored layer of the CRM sidebar.

	A layer anchors a new shipped row by its neighbours in the base, so a layer that moved
	Dashboard would leave Inbox where Dashboard used to be. A layer that hides Dashboard gets
	Inbox at the top. A layer that already places Inbox keeps its own choice.
	"""
	address = SidebarAddress.of(SIDEBAR)
	# the site layer first: a user's layer is stored against the site's
	users = frappe.get_all("Custom Sidebar", {"sidebar": SIDEBAR}, pluck="user")
	for user in sorted((user or None for user in users), key=bool):
		if any(item_key(row) == INBOX for row in address.layer(user).sidebar_items):
			continue
		# a layer an older rule now refuses keeps its rows; the migrate goes on
		try:
			place_inbox_in_layer(address, user)
		except Exception:
			frappe.log_error(f"Inbox not placed in the CRM sidebar layer of {user or 'the site'}")


def place_inbox_in_layer(address: SidebarAddress, user: str | None) -> None:
	"""Rewrite one layer as its owner, since a user's layer is filtered by what they may read."""
	session_user = frappe.session.user
	if user:
		frappe.set_user(user)  # nosemgrep: frappe-setuser
	try:
		items = arrangement_of(address, user)
		if place_inbox(items):
			write_layer(address, user, items)
	finally:
		if user:
			frappe.set_user(session_user)  # nosemgrep: frappe-setuser


def place_inbox(items: list[dict]) -> bool:
	"""Move Inbox right after the shown Dashboard row, else to the top; False if nothing moved."""
	inbox = next((item for item in items if item["key"] == INBOX), None)
	if not inbox:
		return False
	was_at = items.index(inbox)
	items.remove(inbox)
	dashboard = next(
		(at for at, item in enumerate(items) if item["key"] == "dashboard" and not item.get("hidden")), -1
	)
	items.insert(dashboard + 1, inbox)
	return dashboard + 1 != was_at
