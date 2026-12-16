# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import re
from itertools import pairwise
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import get_time, get_user_display_id


class CRMBookingPage(Document):
	def validate(self):
		self.route = re.sub(r"[^a-z0-9-]+", "-", (self.route or self.title).strip().lower()).strip("-")
		if not self.route:
			frappe.throw(_("Route is required"))
		if self.duration <= 0:
			frappe.throw(_("Duration must be more than zero"))
		for field in ("slot_interval", "buffer", "min_notice", "max_days_ahead"):
			if (self.get(field) or 0) < 0:
				frappe.throw(_("{0} can't be negative").format(_(self.meta.get_label(field))))
		if self.timezone:
			try:
				ZoneInfo(self.timezone)
			except (ZoneInfoNotFoundError, ValueError):
				frappe.throw(_("{0} is not a valid timezone").format(self.timezone))
		self.validate_hours()
		self.validate_editor()
		self.validate_hosts()
		self.validate_location()
		self.ensure_form()

	def validate_editor(self):
		"""Sales Users edit only pages they host. Checked against the saved hosts, so
		nobody can add themselves to someone else's page."""
		if is_page_manager() or self.is_new():
			return
		saved = frappe.get_all(
			"CRM Booking Page Host", filters={"parent": self.name, "parenttype": self.doctype}, pluck="user"
		)
		if frappe.session.user not in saved:
			frappe.throw(_("Only this page's hosts can change it"), frappe.PermissionError)

	def validate_hosts(self):
		hosts = [h.user for h in self.hosts]
		if len(hosts) != len(set(hosts)):
			frappe.throw(_("A host is listed more than once"))
		allowed = crm_users(hosts)
		for host in hosts:
			if host not in allowed:
				frappe.throw(
					_("{0} can't host bookings: they aren't a CRM user").format(get_user_display_id(host))
				)

	def validate_location(self):
		if self.location_type != "Custom link":
			return
		for link in [h.meeting_link for h in self.hosts if h.meeting_link]:
			if not is_web_link(link):
				frappe.throw(_("The meeting link must start with https:// or http://"))
		if not self.hosts_changed():
			return
		if len(self.hosts) > 1:
			self.validate_host_links()
		elif self.hosts and not (self.hosts[0].meeting_link or is_web_link(self.location)):
			host = self.hosts[0]
			frappe.throw(
				_("Add a meeting link for {0}").format(host.full_name or get_user_display_id(host.user))
			)

	def hosts_changed(self) -> bool:
		"""Pages saved before host links existed keep saving until their hosts or location change."""
		before = self.get_doc_before_save()
		return not before or host_links(before) != host_links(self)

	def validate_host_links(self):
		"""Hosts sharing a link would meet guests booked at the same time in one room."""
		seen = {}
		for host in self.hosts:
			name = host.full_name or get_user_display_id(host.user)
			link = (host.meeting_link or "").strip().rstrip("/")
			if not link:
				frappe.throw(_("Add a meeting link for {0}").format(name))
			if link in seen:
				frappe.throw(_("{0} and {1} have the same meeting link").format(seen[link], name))
			seen[link] = name

	def validate_hours(self):
		by_day = {}
		for row in self.availability:
			start, end = get_time(row.start_time), get_time(row.end_time)
			if start >= end:
				frappe.throw(_("{0}: end time must be after the start time").format(_(row.workday)))
			by_day.setdefault(row.workday, []).append((start, end))
		for day, ranges in by_day.items():
			ranges.sort()
			for (_start, prev_end), (next_start, _end) in pairwise(ranges):
				if next_start < prev_end:
					frappe.throw(_("{0}: hours overlap").format(_(day)))

	def ensure_form(self):
		"""Each page owns a CRM web form for its document type, created with the page.
		Bookings need an email, so the form always asks for one."""
		from crm.api.settings.web_forms import save_crm_form

		if not self.is_new() and self.has_value_changed("web_form"):
			frappe.throw(_("A booking page's form can't be swapped for another"))
		if self.web_form and not is_own_form(self.web_form, self.name):
			frappe.throw(_("A booking page can only use the form made for it"))
		if not self.web_form:
			# Web Forms are named after their title, so make it unique; it's never shown
			key = frappe.generate_hash(length=10).lower()
			self.web_form = save_crm_form(
				None,
				{
					"title": f"{self.title} (booking {key})",
					"route": f"crm-booking-{key}",
					"document_type": self.document_type or "CRM Lead",
					"published": 0,
				},
			)["name"]
		form = frappe.get_doc("Web Form", self.web_form)
		if form.doc_type != self.document_type:
			frappe.throw(_("This page's form creates a {0}").format(_(form.doc_type)))
		email = next((f for f in form.web_form_fields if f.fieldname == "email"), None)
		if not email:
			frappe.throw(_("The form needs an Email field, so people can be sent their booking"))
		if not email.reqd:
			email.db_set("reqd", 1)

	def after_delete(self):
		# the page's own form goes with it (bookings block deleting a page that has any)
		if self.web_form and frappe.db.exists("Web Form", self.web_form) and is_own_form(self.web_form):
			frappe.delete_doc("Web Form", self.web_form, ignore_permissions=True, force=True)


def is_web_link(value: str | None) -> bool:
	"""A page's location can be an address left from In person; only a web link is a meeting room."""
	return bool(re.match(r"^https?://", (value or "").strip(), re.IGNORECASE))


def host_links(page) -> tuple:
	return page.location_type, page.location or "", [(h.user, h.meeting_link or "") for h in page.hosts]


def is_page_manager(user: str | None = None) -> bool:
	return bool({"System Manager", "Sales Manager"} & set(frappe.get_roles(user)))


def is_own_form(web_form: str, page: str | None = None) -> bool:
	"""Whether `web_form` is one a booking page made for itself, and no other page uses it."""
	if not (frappe.db.get_value("Web Form", web_form, "route") or "").startswith("crm-booking-"):
		return False
	others = frappe.get_all(
		"CRM Booking Page", filters={"web_form": web_form, "name": ["!=", page or ""]}, limit=1
	)
	return not others


def has_permission(doc, ptype, user=None):
	"""Anyone in sales can see pages; a Sales User changes or deletes only pages they host."""
	if ptype in ("read", "select", "print", "email", "report", "export", "share") or is_page_manager(user):
		return True
	if doc.is_new():
		return True
	user = user or frappe.session.user
	return bool(
		frappe.db.exists(
			"CRM Booking Page Host", {"parent": doc.name, "parenttype": doc.doctype, "user": user}
		)
	)


def crm_users(users: list[str]) -> set[str]:
	"""The users who can host bookings: System Users with a CRM role."""
	with_role = frappe.get_all(
		"Has Role",
		filters={
			"parenttype": "User",
			"parent": ["in", users or [""]],
			"role": ["in", ["Sales User", "Sales Manager", "System Manager"]],
		},
		pluck="parent",
	)
	system_users = frappe.get_all(
		"User", filters={"name": ["in", users or [""]], "user_type": "System User"}, pluck="name"
	)
	return (set(with_role) & set(system_users)) - {"Guest"}
