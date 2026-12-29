# Copyright (c) 2023, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

from typing import ClassVar

import frappe
from frappe import _
from frappe.desk.form.assign_to import _add as assign
from frappe.model.document import Document

from crm.api import deal as deal_api
from crm.api.deal import exchange_rate
from crm.api.deal.creation import (  # released import path
	contact_exists,
	create_contact,
	create_organization,
)
from crm.api.deprecation import moved_to
from crm.api.record.additional_activities import (
	SLA_TRACKING_FIELDS,
	get_call_note_and_task_rows,
	get_other_record_rows,
	get_sla_rows,
)
from crm.api.whatsapp_number_change import apply_number_change, check_number_change
from crm.fcrm.doctype.crm_products.crm_products import set_product_totals
from crm.fcrm.doctype.crm_service_level_agreement.utils import get_sla
from crm.fcrm.doctype.crm_status_change_log.crm_status_change_log import add_status_change_log
from crm.integrations.sla import STATUS_SOURCE_FIELDS, set_status_source_by_hand


class CRMDeal(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		from crm.fcrm.doctype.crm_contacts.crm_contacts import CRMContacts
		from crm.fcrm.doctype.crm_products.crm_products import CRMProducts
		from crm.fcrm.doctype.crm_rolling_response_time.crm_rolling_response_time import (
			CRMRollingResponseTime,
		)
		from crm.fcrm.doctype.crm_status_change_log.crm_status_change_log import CRMStatusChangeLog

		annual_revenue: DF.Currency
		awaiting_reply_since: DF.Datetime | None
		closed_date: DF.Date | None
		communication_status: DF.Link | None
		communication_status_set_by: DF.Link | None
		communication_status_set_on: DF.Datetime | None
		communication_status_source: DF.Literal["", "Email", "WhatsApp", "Call", "Manual"]
		contact: DF.Link | None
		contacts: DF.Table[CRMContacts]
		currency: DF.Link | None
		deal_owner: DF.Link | None
		deal_value: DF.Currency
		email: DF.Data | None
		exchange_rate: DF.Float
		expected_closure_date: DF.Date | None
		expected_deal_value: DF.Currency
		first_name: DF.Data | None
		first_responded_on: DF.Datetime | None
		first_response_time: DF.Duration | None
		gender: DF.Link | None
		industry: DF.Link | None
		job_title: DF.Data | None
		last_inbound_at: DF.Datetime | None
		last_name: DF.Data | None
		last_outbound_at: DF.Datetime | None
		last_responded_on: DF.Datetime | None
		last_response_time: DF.Duration | None
		lead: DF.Link | None
		lead_name: DF.Data | None
		lost_notes: DF.Text | None
		lost_reason: DF.Link | None
		mobile_no: DF.Data | None
		naming_series: DF.Literal["CRM-DEAL-.YYYY.-"]
		net_total: DF.Currency
		next_step: DF.Data | None
		no_of_employees: DF.Literal["1-10", "11-50", "51-200", "201-500", "501-1000", "1000+"]
		organization: DF.Link | None
		organization_name: DF.Data | None
		phone: DF.Data | None
		probability: DF.Percent
		products: DF.Table[CRMProducts]
		response_by: DF.Datetime | None
		rolling_responses: DF.Table[CRMRollingResponseTime]
		salutation: DF.Link | None
		sla: DF.Link | None
		sla_creation: DF.Datetime | None
		sla_status: DF.Literal["", "First Response Due", "Rolling Response Due", "Failed", "Fulfilled"]
		source: DF.Link | None
		status: DF.Link
		status_change_log: DF.Table[CRMStatusChangeLog]
		territory: DF.Link | None
		total: DF.Currency
		website: DF.Data | None
	# end: auto-generated types

	# SLA rows replace the SLA field changes; `lead` shows as the lead's rows
	timeline_config: ClassVar[dict] = {
		"hide": ["view"],
		"hide_fields": [*SLA_TRACKING_FIELDS, *STATUS_SOURCE_FIELDS, "lead"],
	}

	def get_additional_activities(self) -> list[dict]:
		"""The deal's calls, notes, tasks and SLA events, then the timeline of the lead it came from."""
		rows = get_call_note_and_task_rows(self)
		lead_rows = (
			get_other_record_rows("CRM Lead", self.lead, {row["key"] for row in rows}) if self.lead else []
		)
		# a converted deal copies the lead's SLA fields; the lead's rows show those events already
		return rows + get_sla_rows(self, since=self.creation if lead_rows else None) + lead_rows

	def before_insert(self):
		# apply CRM enrichment (source/organization/contact) when created via a web form
		from crm.api.settings.web_forms import enrich_form_submission

		enrich_form_submission(self)

	def before_validate(self):
		self.set_sla()

	def validate(self):
		self.validate_status()
		self.set_primary_contact()
		self.set_primary_email_mobile_no()
		check_number_change(self)
		set_status_source_by_hand(self)
		if not self.is_new() and self.has_value_changed("deal_owner") and self.deal_owner:
			self.share_with_agent(self.deal_owner)
			self.assign_agent(self.deal_owner)
		if self.has_value_changed("status"):
			add_status_change_log(self)
			if frappe.db.get_value("CRM Deal Status", self.status, "type") == "Won":
				self.closed_date = frappe.utils.nowdate()
		set_product_totals(self)
		self.validate_forecasting_fields()
		self.validate_lost_reason()
		self.update_exchange_rate()
		if self.organization and (self.is_new() or self.has_value_changed("organization")):
			self.copy_enrichment_from_organization()

	def after_insert(self):
		if self.deal_owner:
			if self.deal_owner != frappe.session.user:
				self.share_with_agent(self.deal_owner)
			self.assign_agent(self.deal_owner)

		# Auto-enrich a new Deal from its website (best-effort, background job).
		from crm.domain_enrichment.tasks import auto_enrich_on_create

		auto_enrich_on_create(self)

	def before_save(self):
		self.apply_sla()

	def on_update(self):
		apply_number_change(self)
		self.link_contacts()

	def on_trash(self):
		unlink_contacts(self.name, get_linked_contacts(self.name))

	def link_contacts(self):
		"""Link each contact to the deal, as ERPNext finds a party's contacts by their links."""
		before = self.get_doc_before_save()
		contacts = {row.contact for row in self.contacts if row.contact}
		removed = {row.contact for row in before.contacts if row.contact} - contacts if before else set()
		linked = get_linked_contacts(self.name)
		for name in contacts - linked:
			contact = frappe.get_doc("Contact", name)
			contact.append("links", {"link_doctype": "CRM Deal", "link_name": self.name})
			contact.save(ignore_permissions=True)
		unlink_contacts(self.name, linked & removed)

	def validate_status(self):
		if self.is_new() and not self.status:
			# Qualification while it is the Open stage; setup can make another stage first
			if frappe.db.exists("CRM Deal Status", {"name": "Qualification", "type": "Open"}):
				self.status = "Qualification"
			else:
				self.status = frappe.get_all(
					"CRM Deal Status", {"type": "Open"}, pluck="name", order_by="position asc"
				)[0]

	def set_primary_contact(self, contact=None):
		if not self.contacts:
			return

		if not contact and len(self.contacts) == 1:
			self.contacts[0].is_primary = 1
		elif contact:
			for d in self.contacts:
				if d.contact == contact:
					d.is_primary = 1
				else:
					d.is_primary = 0

	def set_primary_email_mobile_no(self):
		if not self.contacts:
			self.email = ""
			self.mobile_no = ""
			self.phone = ""
			return

		if len([contact for contact in self.contacts if contact.is_primary]) > 1:
			frappe.throw(_("Only one {0} can be set as primary.").format(frappe.bold("Contact")))

		primary_contact_exists = False
		for d in self.contacts:
			if d.is_primary == 1:
				primary_contact_exists = True
				self.email = d.email.strip() if d.email else ""
				self.mobile_no = d.mobile_no.strip() if d.mobile_no else ""
				self.phone = d.phone.strip() if d.phone else ""
				break

		if not primary_contact_exists:
			self.email = ""
			self.mobile_no = ""
			self.phone = ""

	def assign_agent(self, agent):
		if not agent:
			return

		assignees = self.get_assigned_users()
		if assignees:
			for assignee in assignees:
				if agent == assignee:
					# the agent is already set as an assignee
					return

		assign({"assign_to": [agent], "doctype": "CRM Deal", "name": self.name}, ignore_permissions=True)

	def share_with_agent(self, agent):
		if not agent:
			return

		docshares = frappe.get_all(
			"DocShare",
			filters={"share_name": self.name, "share_doctype": self.doctype},
			fields=["name", "user"],
		)

		shared_with = [d.user for d in docshares] + [agent]

		for user in shared_with:
			if user == agent and not frappe.db.exists(
				"DocShare",
				{"user": agent, "share_name": self.name, "share_doctype": self.doctype},
			):
				frappe.share.add_docshare(
					self.doctype,
					self.name,
					agent,
					write=1,
					flags={"ignore_share_permission": True},
				)
			elif user != agent:
				frappe.share.remove(
					self.doctype,
					self.name,
					user,
					flags={"ignore_share_permission": True, "ignore_permissions": True},
				)

	def copy_enrichment_from_organization(self):
		"""Fill-empty copy of the linked enriched Organization's fields onto this Deal.

		Called from ``validate`` when ``organization`` is set or changed to an
		already-enriched CRM Organization. The shared helper mutates ``self`` in place
		(fill-empty, so user-entered data is preserved); the in-progress save persists
		the changes. Best-effort -- never blocks the Deal save.
		"""
		from crm.domain_enrichment.cross_record import copy_enrichment_from_organization

		return copy_enrichment_from_organization(self)

	def set_sla(self):
		"""
		Find an SLA to apply to the deal.
		"""
		if self.sla:
			return

		sla = get_sla(self)
		if not sla:
			self.first_responded_on = None
			self.first_response_time = None
			return
		self.sla = sla.name

	def apply_sla(self):
		"""
		Apply SLA if set.
		"""
		if not self.sla:
			return
		sla = frappe.get_last_doc("CRM Service Level Agreement", {"name": self.sla})
		if sla:
			sla.apply(self)

	def update_closed_date(self):
		"""
		Update the closed date based on the "Won" status.
		"""
		if self.status == "Won" and not self.closed_date:
			self.closed_date = frappe.utils.nowdate()

	def update_default_probability(self):
		"""
		Update the default probability based on the status.
		"""
		if not self.probability or self.probability == 0:
			self.probability = frappe.db.get_value("CRM Deal Status", self.status, "probability") or 0

	def update_expected_deal_value(self):
		"""
		Update the expected deal value based on the net total or total.
		"""
		if frappe.db.get_single_value("FCRM Settings", "auto_update_expected_deal_value") and (
			self.net_total or self.total
		):
			self.expected_deal_value = self.net_total or self.total

	def validate_forecasting_fields(self):
		self.update_closed_date()
		self.update_default_probability()
		self.update_expected_deal_value()
		if frappe.db.get_single_value("FCRM Settings", "enable_forecasting"):
			if not self.expected_deal_value or self.expected_deal_value == 0:
				frappe.throw(_("Expected deal value is required."), frappe.MandatoryError)
			if not self.expected_closure_date:
				frappe.throw(_("Expected closure date is required."), frappe.MandatoryError)

	def validate_lost_reason(self):
		"""
		Validate the lost reason if the status is set to "Lost".
		"""
		if self.status and frappe.get_cached_value("CRM Deal Status", self.status, "type") == "Lost":
			if not self.lost_reason:
				frappe.throw(_("Please specify a reason for losing the deal."), frappe.ValidationError)
			elif self.lost_reason == "Other" and not self.lost_notes:
				frappe.throw(_("Please specify the reason for losing the deal."), frappe.ValidationError)

	def update_exchange_rate(self):
		if self.has_value_changed("currency") or not self.exchange_rate:
			system_currency = frappe.db.get_single_value("FCRM Settings", "currency") or "USD"
			rate = 1
			if self.currency and self.currency != system_currency:
				rate = exchange_rate.get_rate(self.currency, system_currency)

			self.db_set("exchange_rate", rate)

	@staticmethod
	def default_kanban_settings():
		return {
			"column_field": "status",
			"title_field": "organization",
			"kanban_fields": '["deal_value", "email", "mobile_no", "_assign", "modified"]',
		}


def get_linked_contacts(deal: str) -> set[str]:
	Link = frappe.qb.DocType("Dynamic Link")
	query = (
		frappe.qb.from_(Link)
		.select(Link.parent)
		.where((Link.parenttype == "Contact") & (Link.link_doctype == "CRM Deal") & (Link.link_name == deal))
	)
	return set(query.run(pluck=True))


def unlink_contacts(deal: str, names: set[str]) -> None:
	for name in names:
		contact = frappe.get_doc("Contact", name)
		contact.links = [
			link for link in contact.links if (link.link_doctype, link.link_name) != ("CRM Deal", deal)
		]
		contact.save(ignore_permissions=True)


@frappe.whitelist(methods=["POST"])
@moved_to(deal_api.add_contact)
def add_contact(deal: str, contact: str):
	return deal_api.add_contact(deal, contact)


@frappe.whitelist(methods=["POST"])
@moved_to(deal_api.remove_contact)
def remove_contact(deal: str, contact: str):
	return deal_api.remove_contact(deal, contact)


@frappe.whitelist(methods=["POST"])
@moved_to(deal_api.set_primary_contact)
def set_primary_contact(deal: str, contact: str):
	return deal_api.set_primary_contact(deal, contact)


@frappe.whitelist(methods=["POST"])
@moved_to(deal_api.create_deal)
def create_deal(doc: dict):
	return deal_api.create_deal(doc)
