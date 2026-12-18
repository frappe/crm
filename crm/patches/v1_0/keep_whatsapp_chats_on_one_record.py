from collections import defaultdict

import frappe
from frappe.utils import create_batch

from crm.api.whatsapp_conversation import HOLDER_DOCTYPES, crm_profile_links, move

BATCH_SIZE = 500


def execute():
	"""Leave each CRM WhatsApp conversation on one lead or deal. The other records keep only
	the messages filed under them; Contact links stay."""
	if not frappe.db.exists("DocType", "WA Profile"):
		return
	links = _holder_links()
	for batch in create_batch(list(links), BATCH_SIZE):
		records = Records([link for profile in batch for link in links[profile]])
		latest = _latest_references(batch)
		for profile in batch:
			keep = records.choose(links[profile], latest.get(profile))
			if keep and links[profile] != [keep]:
				move(profile, *keep)


class Records:
	"""The live leads and deals that a batch of conversations links to."""

	def __init__(self, links: list[tuple[str, str]]):
		self.leads = self._load("CRM Lead", links, ["converted"])
		self.deals = self._load("CRM Deal", links, ["status"])
		self.deal_of_lead = self._deals_of_converted_leads()
		self.closed_statuses = set(
			frappe.get_all("CRM Deal Status", {"type": ("in", ("Won", "Lost"))}, pluck="name")
		)

	def choose(self, links: list[tuple[str, str]], latest: tuple[str, str] | None) -> tuple[str, str] | None:
		leads = _newest_linked(links, "CRM Lead", self.leads)
		deals = _newest_linked(links, "CRM Deal", self.deals)
		live = {("CRM Lead", lead.name) for lead in leads} | {("CRM Deal", deal.name) for deal in deals}
		if latest in live:
			return self._deal_for(*latest)
		if converted := [lead for lead in leads if lead.name in self.deal_of_lead]:
			return self._deal_for("CRM Lead", converted[0].name)
		if open_deals := [deal for deal in deals if deal.status not in self.closed_statuses]:
			return ("CRM Deal", open_deals[0].name)
		if deals:
			return ("CRM Deal", deals[0].name)
		return ("CRM Lead", leads[0].name) if leads else None

	def _deal_for(self, doctype: str, name: str) -> tuple[str, str]:
		if doctype == "CRM Lead" and name in self.deal_of_lead:
			return ("CRM Deal", self.deal_of_lead[name])
		return (doctype, name)

	def _deals_of_converted_leads(self) -> dict[str, str]:
		converted = [lead.name for lead in self.leads.values() if lead.converted]
		if not converted:
			return {}
		deals = frappe.get_all(
			"CRM Deal", {"lead": ("in", converted)}, ["name", "lead"], order_by="modified asc"
		)
		return {deal.lead: deal.name for deal in deals}

	@staticmethod
	def _load(doctype: str, links: list[tuple[str, str]], fields: list[str]) -> dict:
		names = list({name for linked, name in links if linked == doctype})
		if not names:
			return {}
		rows = frappe.get_all(doctype, {"name": ("in", names)}, ["name", "modified", *fields])
		return {row.name: row for row in rows}


def _holder_links() -> dict[str, list[tuple[str, str]]]:
	query, Link = crm_profile_links()
	rows = (
		query.select(Link.parent, Link.link_doctype, Link.link_name)
		.where(Link.link_doctype.isin(HOLDER_DOCTYPES))
		.orderby(Link.parent)
		.orderby(Link.idx)
	).run()
	links = defaultdict(list)
	for profile, doctype, name in rows:
		links[profile].append((doctype, name))
	return links


def _latest_references(profiles: list[str]) -> dict[str, tuple[str, str]]:
	rows = frappe.db.sql(
		"""
		SELECT message.to, message.reference_doctype, message.reference_docname
		FROM `tabWA Message` message
		JOIN (
			SELECT `to`, MAX(creation) creation FROM `tabWA Message`
			WHERE `to` IN %(profiles)s AND reference_doctype IN %(doctypes)s
			GROUP BY `to`
		) latest ON latest.to = message.to AND latest.creation = message.creation
		WHERE message.reference_doctype IN %(doctypes)s
		""",
		{"profiles": profiles, "doctypes": HOLDER_DOCTYPES},
	)
	return {profile: (doctype, name) for profile, doctype, name in rows}


def _newest_linked(links: list[tuple[str, str]], doctype: str, live: dict) -> list:
	"""Links to deleted records are left out."""
	rows = {name: live[name] for linked, name in links if linked == doctype and name in live}
	return sorted(rows.values(), key=lambda row: row.modified, reverse=True)
