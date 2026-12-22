import sqlite3
from urllib.parse import urlparse

import frappe
from frappe.search.sqlite_search import SQLiteSearchIndexMissingError

from crm.api.inbox.unmatched.link import get_own_rows
from crm.api.inbox.unmatched.senders import equals_ignoring_case, is_email_sender
from crm.domain_enrichment.crawler import registrable_domain
from crm.integrations.phone_lookup import get_contacts_with_digits, get_leads_with_digits
from crm.record_search import RECORD_SEARCHES, can_serve, fold
from crm.utils import FREE_EMAIL_DOMAINS, normalize_phone, phone_search_digits

# strongest first: a record found by several keeps the first
REASONS = ("email", "phone", "domain", "name")
MAX_LIMIT = 10
# bounds the deals one signal brings through contacts or organizations
MAX_DEALS = 1000
# past this many record index matches a domain or name is too common to say anything
MAX_INDEX_MATCHES = 1000
# the write check loads each record: stop when the best readable ones are not writable
MAX_WRITE_CHECKS = 50
# as the Inbox titles records: a deal with no organization goes by its person
TITLE_FIELDS = {"CRM Lead": ["lead_name"], "CRM Deal": ["organization", "lead_name"]}


def get_possible_matches(item: str, limit: int) -> list[dict]:
	"""Leads and deals the user can write that may be the Unmatched row's sender, best first."""
	row = get_own_rows([item])[0]
	return SenderMatches(row.sender, row.sender_name).get_rows(max(1, min(limit, MAX_LIMIT)))


class SenderMatches:
	"""Finds records by the sender's email, phone, email domain and name, in that order of strength.

	A hit is (doctype, name, matched_on). Contacts are a signal only: they stand for their deals,
	and a converted lead for its deal, because Link takes only a lead or a deal.
	"""

	def __init__(self, sender: str, sender_name: str | None):
		self.sender = sender
		self.sender_name = (sender_name or "").strip()
		self.is_email = is_email_sender(sender)

	def get_rows(self, limit: int) -> list[dict]:
		found = {}
		for reason in REASONS:
			for doctype, name, matched_on in self.resolve_converted_leads(self.find(reason)):
				found.setdefault((doctype, name), {"reason": reason, "matched_on": matched_on})
		return get_writable_rows(found, limit)

	def find(self, reason: str) -> list[tuple]:
		if reason == "email":
			return self.find_by_email() if self.is_email else []
		if reason == "phone":
			return [] if self.is_email else self.find_by_phone()
		if reason == "domain":
			return self.find_by_domain() if self.is_email else []
		return self.find_by_name() if self.has_real_name else []

	def find_by_email(self) -> list[tuple]:
		# a deal's email is its primary contact's, so the contacts find those deals
		hits = [("CRM Lead", name, self.sender) for name in get_leads_with_email(self.sender)]
		contacts = get_contacts_with_email(self.sender)
		return hits + [
			(doctype, name, self.sender) for doctype, name, _contact in get_contact_deals(contacts)
		]

	def find_by_phone(self) -> list[tuple]:
		digits = phone_search_digits(self.sender)
		if not digits:
			return []
		hits = []
		for lead in get_leads_with_digits(digits, open_only=False, limit=MAX_INDEX_MATCHES):
			number = next(
				(n for n in (lead.mobile_no, lead.phone) if normalize_phone(n) == self.sender), None
			)
			if number:
				hits.append(("CRM Lead", lead.name, number))
		numbers = {}
		for contact in get_contacts_with_digits(digits):
			if normalize_phone(contact.matched_phone) == self.sender:
				numbers.setdefault(contact.name, contact.matched_phone)
		return hits + [(d, name, numbers[contact]) for d, name, contact in get_contact_deals(list(numbers))]

	def find_by_domain(self) -> list[tuple]:
		domain = registrable_domain(self.sender.rpartition("@")[2])
		if not domain or domain in FREE_EMAIL_DOMAINS:
			return []
		hits = []
		for doctype in ("CRM Lead", "CRM Deal"):
			emails = get_field_values(doctype, get_candidates(doctype, domain), "email")
			hits += [(doctype, name, domain) for name, email in emails if get_email_domain(email) == domain]
		contacts = get_field_values("Contact", get_candidates("Contact", domain), "email_id")
		contacts = [name for name, email in contacts if get_email_domain(email) == domain]
		hits += [(doctype, name, domain) for doctype, name, _contact in get_contact_deals(contacts)]
		return hits + [("CRM Deal", name, domain) for name in get_organization_deals(domain)]

	def find_by_name(self) -> list[tuple]:
		leads = self.get_named("CRM Lead", "lead_name")
		contacts = dict(self.get_named("Contact", "full_name"))
		deals = get_contact_deals(list(contacts))
		hits = [("CRM Lead", name, lead_name) for name, lead_name in leads]
		return hits + [(d, name, contacts[contact]) for d, name, contact in deals]

	def get_named(self, doctype: str, field: str) -> list[tuple]:
		"""Index candidates whose name holds the sender's: the index also holds their email,
		organization and number."""
		names = get_field_values(doctype, get_candidates(doctype, self.sender_name), field)
		sender_name = fold(self.sender_name)
		return [(name, value) for name, value in names if value and sender_name in fold(value)]

	@property
	def has_real_name(self) -> bool:
		"""Mail with no display name carries the address as the name, WhatsApp the number."""
		name = self.sender_name
		return bool(name) and "@" not in name and any(char.isalpha() for char in name)

	def resolve_converted_leads(self, hits: list[tuple]) -> list[tuple]:
		leads = [name for doctype, name, _matched_on in hits if doctype == "CRM Lead"]
		deals = get_converted_lead_deals(leads)
		resolved = []
		for doctype, name, matched_on in hits:
			if doctype == "CRM Lead" and name in deals:
				resolved += [("CRM Deal", deal, matched_on) for deal in deals[name]]
			else:
				resolved.append((doctype, name, matched_on))
		return resolved


def get_writable_rows(found: dict, limit: int) -> list[dict]:
	"""The `limit` best found records the user can write: the permission query first, then the
	write check on the best ones only."""
	rows = []
	for doctype, title_fields in TITLE_FIELDS.items():
		names = [name for found_doctype, name in found if found_doctype == doctype]
		if names:
			rows += get_readable_rows(doctype, names, title_fields, found)
	rows.sort(key=lambda row: row["modified"], reverse=True)
	rows.sort(key=lambda row: REASONS.index(row["reason"]))
	writable = []
	for row in rows[:MAX_WRITE_CHECKS]:
		if len(writable) == limit:
			break
		if frappe.has_permission(row["doctype"], "write", row["name"]):
			del row["modified"]
			writable.append(row)
	return writable


def get_readable_rows(doctype: str, names: list[str], title_fields: list[str], found: dict) -> list[dict]:
	records = frappe.get_list(
		doctype,
		filters={"name": ("in", names)},
		fields=["name", "status", "modified", *title_fields],
	)
	return [
		{
			"doctype": doctype,
			"name": record.name,
			"title": next((record[field] for field in title_fields if record[field]), record.name),
			"status": record.status,
			**found[(doctype, record.name)],
			"modified": record.modified,
		}
		for record in records
	]


def get_leads_with_email(address: str) -> list[str]:
	lead = frappe.qb.DocType("CRM Lead")
	return (
		frappe.qb.from_(lead)
		.select(lead.name)
		.where(equals_ignoring_case(lead.email, address))
		.run(pluck=True)
	)


def get_contacts_with_email(address: str) -> list[str]:
	row = frappe.qb.DocType("Contact Email")
	contact = frappe.qb.DocType("Contact")
	by_row = (
		frappe.qb.from_(row)
		.select(row.parent)
		.where((row.parenttype == "Contact") & equals_ignoring_case(row.email_id, address))
		.run(pluck=True)
	)
	by_field = (
		frappe.qb.from_(contact)
		.select(contact.name)
		.where(equals_ignoring_case(contact.email_id, address))
		.run(pluck=True)
	)
	return list(dict.fromkeys(by_row + by_field))


def get_contact_deals(contacts: list[str]) -> list[tuple]:
	"""(doctype, deal, contact) for each deal a contact is on, primary or not."""
	if not contacts:
		return []
	rows = frappe.get_all(
		"CRM Contacts",
		filters={"parenttype": "CRM Deal", "contact": ("in", contacts)},
		fields=["parent", "contact"],
		limit=MAX_DEALS,
	)
	return [("CRM Deal", row.parent, row.contact) for row in rows]


def get_converted_lead_deals(leads: list[str]) -> dict[str, list[str]]:
	if not leads:
		return {}
	lead = frappe.qb.DocType("CRM Lead")
	deal = frappe.qb.DocType("CRM Deal")
	rows = (
		frappe.qb.from_(deal)
		.join(lead)
		.on(lead.name == deal.lead)
		.select(deal.name, deal.lead)
		.where(lead.name.isin(leads) & (lead.converted == 1))
		.run(as_dict=True)
	)
	deals = {}
	for row in rows:
		deals.setdefault(row.lead, []).append(row.name)
	return deals


def get_organization_deals(domain: str) -> list[str]:
	websites = get_field_values("CRM Organization", get_candidates("CRM Organization", domain), "website")
	organizations = [name for name, website in websites if get_website_domain(website) == domain]
	if not organizations:
		return []
	return frappe.get_all(
		"CRM Deal",
		filters={"organization": ("in", organizations)},
		pluck="name",
		order_by="modified desc",
		limit=MAX_DEALS,
	)


def get_candidates(doctype: str, text: str) -> list[str]:
	"""The record index's names holding the text; none when it is too common or the index is not
	built: no LIKE fallback, which costs hundreds of milliseconds."""
	if not can_serve(text):
		return []
	try:
		return RECORD_SEARCHES[doctype]().get_candidates(text, MAX_INDEX_MATCHES) or []
	except (sqlite3.Error, SQLiteSearchIndexMissingError):
		# once per request: one pane open asks the index up to six times
		if not frappe.flags.crm_possible_matches_index_failed:
			frappe.flags.crm_possible_matches_index_failed = True
			frappe.log_error(title=f"CRM record search failed for {doctype}")
		return []


def get_field_values(doctype: str, names: list[str], field: str) -> list[tuple]:
	if not names:
		return []
	return frappe.get_all(doctype, filters={"name": ("in", names)}, fields=["name", field], as_list=True)


def get_email_domain(email: str | None) -> str:
	return registrable_domain(email.strip().rpartition("@")[2]) if email and "@" in email else ""


def get_website_domain(website: str | None) -> str:
	if not website:
		return ""
	website = website.strip()
	netloc = urlparse(website if "//" in website else f"//{website}").netloc
	return registrable_domain(netloc) if netloc else ""
