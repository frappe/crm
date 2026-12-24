import hashlib
import secrets

import frappe
from frappe import _
from frappe.utils import add_to_date, get_datetime, now_datetime

from crm.fcrm.doctype.crm_booking.crm_booking import sees_all_bookings
from crm.utils.site_url import get_site_url

INVITE_DAYS = 14


class InviteLinkError(frappe.ValidationError):
	pass


def create_invite(doctype: str, name: str, booking_page: str) -> dict:
	"""The user's open link for this record and page, or a new one: reps get one link each,
	not one per dialog opened."""
	frappe.has_permission(doctype, "write", name, throw=True)
	page = frappe.get_doc("CRM Booking Page", booking_page)
	check_hosts_page(page)
	# the row lock keeps two dialogs opened at once from making two links
	if not frappe.db.get_value(doctype, name, "email", for_update=True):
		frappe.throw(_("Add an email to this lead or deal first"))

	invite = open_invite_of(doctype, name, page.name) or new_invite(doctype, name, page.name)
	return {
		"name": invite.name,
		"url": invite_url(page.route, invite.get_password("token")),
		"expires_on": invite.expires_on,
		"shared_by": invite.shared_by if invite.shared else "",
	}


def open_invite_of(doctype: str, name: str, booking_page: str):
	found = frappe.get_all(
		"CRM Booking Invite",
		filters={
			"reference_doctype": doctype,
			"reference_docname": name,
			"booking_page": booking_page,
			"host": frappe.session.user,
			"status": "Open",
			"expires_on": [">", now_datetime()],
		},
		order_by="creation desc",
		limit=1,
		pluck="name",
	)
	return frappe.get_doc("CRM Booking Invite", found[0]) if found else None


def new_invite(doctype: str, name: str, booking_page: str):
	token = secrets.token_urlsafe(32)
	return frappe.get_doc(
		{
			"doctype": "CRM Booking Invite",
			"booking_page": booking_page,
			"reference_doctype": doctype,
			"reference_docname": name,
			"host": frappe.session.user,
			"token_hash": hash_token(token),
			"token": token,
			"expires_on": add_to_date(now_datetime(), days=INVITE_DAYS),
		}
	).insert(ignore_permissions=True)


def hosted_pages() -> list[dict]:
	return frappe.get_list(
		"CRM Booking Page",
		filters=[["enabled", "=", 1], ["CRM Booking Page Host", "user", "=", frappe.session.user]],
		fields=["name", "title", "duration"],
		order_by="title asc",
		distinct=True,
	)


def mark_copied(name: str) -> dict:
	mark_shared(get_invite_to_share(name), "Copy")
	return {}


def mark_shared(invite, by: str):
	"""Email wins: a link known to have gone out by email stays marked so after a copy."""
	if invite.shared and invite.shared_by in (by, "Email"):
		return
	invite.db_set({"shared": 1, "shared_by": by})
	publish_invite_update(invite)


def reopen_invite_of(booking_name: str):
	"""A cancelled booking hands its link back to the guest, until the link expires."""
	name = frappe.db.get_value("CRM Booking Invite", {"booking": booking_name, "status": "Booked"})
	if not name:
		return
	invite = frappe.get_doc("CRM Booking Invite", name)
	invite.db_set({"status": "Open", "booking": None})
	publish_invite_update(invite)


def publish_invite_update(invite):
	"""Tell the record's page, and the page of the deal its lead became, where a booking lands."""
	records = [(invite.reference_doctype, invite.reference_docname)]
	if deal := converted_deal_of(invite.reference_doctype, invite.reference_docname):
		records.append(("CRM Deal", deal))
	for doctype, name in records:
		frappe.publish_realtime(
			"crm_booking_invite_update",
			{"doctype": doctype, "name": name},
			doctype=doctype,
			docname=name,
			after_commit=True,
		)


def converted_lead_of(doctype: str, name: str) -> list[tuple[str, str]]:
	"""A deal's emails may carry links sent from its lead, which keep pointing at the lead."""
	lead = doctype == "CRM Deal" and frappe.db.get_value("CRM Deal", name, "lead")
	if lead and converted_deal_of("CRM Lead", lead) == name:
		return [("CRM Lead", lead)]
	return []


def converted_deal_of(doctype: str, name: str) -> str | None:
	"""The deal a converted lead became, while it is the only deal naming the lead.

	Any deal writer can point a deal's lead field at another lead, and that must not
	take over the lead's links."""
	if doctype != "CRM Lead" or not frappe.db.get_value("CRM Lead", name, "converted"):
		return None
	deals = frappe.get_all("CRM Deal", filters={"lead": name}, pluck="name", limit=2)
	return deals[0] if len(deals) == 1 else None


def revoke_invite(name: str) -> dict:
	invite = frappe.get_doc("CRM Booking Invite", name)
	user = frappe.session.user
	if invite.host != user and not sees_all_bookings(user):
		frappe.throw(_("Only the link's sender or a manager can revoke it"), frappe.PermissionError)
	if shown_status(invite) != "Open":
		frappe.throw(_("Only an open link can be revoked"))
	for sibling in open_siblings_of(invite):
		revoke_one(frappe.get_doc("CRM Booking Invite", sibling), user)
	revoke_one(invite, user)
	publish_invite_update(invite)
	return {"status": invite.status}


def open_siblings_of(invite) -> list[str]:
	"""A cancelled booking reopens an older link, so the host may hold more than one."""
	return frappe.get_all(
		"CRM Booking Invite",
		filters={
			"host": invite.host,
			"reference_doctype": invite.reference_doctype,
			"reference_docname": invite.reference_docname,
			"booking_page": invite.booking_page,
			"status": "Open",
			"name": ["!=", invite.name],
		},
		pluck="name",
	)


def revoke_one(invite, user: str):
	invite.update({"status": "Revoked", "revoked_by": user, "revoked_on": now_datetime()})
	invite.save(ignore_permissions=True)


def get_open_invite(token: str | None, route: str | None = None, for_update: bool = False):
	"""The invite a guest link opens, or one error that does not tell why the link is dead."""
	invite = find_invite(token, for_update)
	if not invite or invite_state(invite, route) != "open":
		frappe.throw(_("This link no longer works."), exc=InviteLinkError)
	return invite


def find_invite(token: str | None, for_update: bool = False):
	name = token and frappe.db.get_value("CRM Booking Invite", {"token_hash": hash_token(token)})
	return frappe.get_doc("CRM Booking Invite", name, for_update=for_update) if name else None


def invite_state(invite, route: str | None = None) -> str:
	"""open, booked, expired or dead: what the guest page shows for the invite."""
	if invite.status == "Revoked" or not is_bookable(invite, route):
		return "dead"
	if invite.status == "Booked":
		return "booked"
	return "expired" if shown_status(invite) == "Expired" else "open"


def is_bookable(invite, route: str | None) -> bool:
	"""The page is on and at this route, the host still hosts it, and the record exists."""
	page = frappe.db.exists("CRM Booking Page", invite.booking_page) and frappe.get_doc(
		"CRM Booking Page", invite.booking_page
	)
	if not page or not page.enabled or (route and page.route != route):
		return False
	if invite.host not in [h.user for h in page.hosts] or not frappe.db.get_value(
		"User", invite.host, "enabled"
	):
		return False
	return bool(frappe.db.exists(invite.reference_doctype, invite.reference_docname))


def get_invite_to_share(name: str):
	"""Sharing hands out the key to the record, so readers alone may not."""
	invite = frappe.get_doc("CRM Booking Invite", name)
	frappe.has_permission(invite.reference_doctype, "write", invite.reference_docname, throw=True)
	return invite


def shown_status(invite) -> str:
	if invite.status == "Open" and get_datetime(invite.expires_on) <= now_datetime():
		return "Expired"
	return invite.status


def check_hosts_page(page):
	if frappe.session.user not in [h.user for h in page.hosts]:
		frappe.throw(_("You don't host this booking page"), frappe.PermissionError)
	if not page.enabled:
		frappe.throw(_("This booking page is turned off"))


def invite_url(route: str, token: str) -> str:
	return get_site_url(f"/crm-book/{route}?invite={token}")


def hash_token(token: str) -> str:
	return hashlib.sha256(token.encode()).hexdigest()
