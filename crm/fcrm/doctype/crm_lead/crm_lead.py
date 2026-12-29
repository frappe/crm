# Copyright (c) 2023, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import json
from typing import ClassVar

import frappe
from frappe import _
from frappe.desk.doctype.tag.tag import DocTags
from frappe.desk.form.assign_to import _add as assign
from frappe.model.document import Document
from frappe.permissions import has_user_permission
from frappe.utils import validate_email_address

from crm.api.additional_activities import SLA_TRACKING_FIELDS, get_call_note_and_task_rows, get_sla_rows
from crm.api.whatsapp import is_whatsapp_installed
from crm.api.whatsapp_conversation import move_conversations
from crm.api.whatsapp_number_change import apply_number_change, check_number_change
from crm.automation.events import emit_lead_converted
from crm.fcrm.doctype.crm_products.crm_products import set_product_totals
from crm.fcrm.doctype.crm_service_level_agreement.utils import get_sla
from crm.fcrm.doctype.crm_status_change_log.crm_status_change_log import (
	add_status_change_log,
)
from crm.fcrm.doctype.utils import add_or_remove_lost_reason_section_in_sidepanel
from crm.integrations.sla import (
	STATUS_SOURCE_FIELDS,
	keep_server_set_fields,
	set_status_source_by_hand,
	without_server_set_fields,
)

LEAD_DEAL_FIELD_MAP = {"lead_owner": "deal_owner"}


class CRMLead(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		from crm.fcrm.doctype.crm_products.crm_products import CRMProducts
		from crm.fcrm.doctype.crm_rolling_response_time.crm_rolling_response_time import (
			CRMRollingResponseTime,
		)
		from crm.fcrm.doctype.crm_status_change_log.crm_status_change_log import CRMStatusChangeLog

		annual_revenue: DF.Currency
		awaiting_reply_since: DF.Datetime | None
		communication_status: DF.Link | None
		communication_status_set_by: DF.Link | None
		communication_status_set_on: DF.Datetime | None
		communication_status_source: DF.Literal["", "Email", "WhatsApp", "Call", "Manual"]
		converted: DF.Check
		email: DF.Data | None
		facebook_form_id: DF.Data | None
		facebook_lead_id: DF.Data | None
		first_name: DF.Data
		first_responded_on: DF.Datetime | None
		first_response_time: DF.Duration | None
		gender: DF.Link | None
		image: DF.AttachImage | None
		industry: DF.Link | None
		job_title: DF.Data | None
		last_inbound_at: DF.Datetime | None
		last_name: DF.Data | None
		last_outbound_at: DF.Datetime | None
		last_responded_on: DF.Datetime | None
		last_response_time: DF.Duration | None
		lead_name: DF.Data | None
		lead_owner: DF.Link | None
		lead_score: DF.Int
		lead_temperature: DF.Literal["", "Cold", "Warm", "Hot"]
		lost_notes: DF.Text | None
		lost_reason: DF.Link | None
		middle_name: DF.Data | None
		mobile_no: DF.Data | None
		naming_series: DF.Literal["CRM-LEAD-.YYYY.-"]
		net_total: DF.Currency
		no_of_employees: DF.Literal["1-10", "11-50", "51-200", "201-500", "501-1000", "1000+"]
		organization: DF.Data | None
		phone: DF.Data | None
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

	# SLA rows replace the SLA field changes; `converted` shows as the deal's conversion
	timeline_config: ClassVar[dict] = {
		"hide": ["view"],
		"hide_fields": [*SLA_TRACKING_FIELDS, *STATUS_SOURCE_FIELDS, "converted"],
	}

	def get_additional_activities(self) -> list[dict]:
		"""The lead's calls, notes, tasks and SLA events."""
		return get_call_note_and_task_rows(self) + get_sla_rows(self)

	def before_insert(self):
		# apply CRM enrichment (source/contact) when created via a web form
		from crm.api.form import enrich_form_submission

		enrich_form_submission(self)

	def before_validate(self):
		keep_server_set_fields(self)
		self.set_sla()

	def validate(self):
		self.validate_status()
		self.set_full_name()
		self.set_lead_name()
		self.set_title()
		self.validate_email()
		self.validate_unique_fields()
		self.validate_lost_reason()
		set_product_totals(self)
		check_number_change(self)
		set_status_source_by_hand(self)
		if not self.is_new() and self.has_value_changed("lead_owner") and self.lead_owner:
			self.share_with_agent(self.lead_owner)
			self.assign_agent(self.lead_owner)
		if self.has_value_changed("status"):
			add_status_change_log(self)

	def after_insert(self):
		if self.lead_owner:
			if self.lead_owner != frappe.session.user:
				self.share_with_agent(self.lead_owner)
			self.assign_agent(self.lead_owner)

		# Auto-enrich a new Lead from its website (best-effort, background job).
		from crm.domain_enrichment.tasks import auto_enrich_on_create

		auto_enrich_on_create(self)

	def before_save(self):
		self.apply_sla()

	def on_update(self):
		apply_number_change(self)

	def validate_status(self):
		if self.is_new() and not self.status:
			if frappe.db.exists("CRM Lead Status", "New"):
				self.status = "New"
			else:
				self.status = frappe.get_all("CRM Lead Status", {"type": "Open"}, pluck="name")[0]

	def set_full_name(self):
		if self.first_name:
			self.lead_name = " ".join(
				name
				for name in [
					self.salutation,
					self.first_name,
					self.middle_name,
					self.last_name,
				]
				if name
			)

	def set_lead_name(self):
		if not self.lead_name:
			# Check for leads being created through data import
			if not self.organization and not self.email and not self.flags.ignore_mandatory:
				frappe.throw(_("A Lead requires either a person's name or an organization's name"))
			elif self.organization:
				self.lead_name = self.organization
			elif self.email:
				self.lead_name = self.email.split("@")[0]
			else:
				self.lead_name = "Unnamed Lead"

	def set_title(self):
		self.title = self.organization or self.lead_name

	def validate_email(self):
		if self.email:
			if not self.flags.ignore_email_validation:
				validate_email_address(self.email, throw=True)

			if self.email == self.lead_owner:
				frappe.throw(_("Lead Owner cannot be same as the Lead Email Address"))

	def validate_unique_fields(self):
		# DB may keep a non-unique index when Unique is set via Customize Form
		for df in self.meta.get("fields", {"unique": 1}):
			value = self.get(df.fieldname)
			if value and frappe.db.exists(self.doctype, {df.fieldname: value, "name": ("!=", self.name)}):
				frappe.throw(
					_("{0} {1} already exists").format(_(df.label), frappe.bold(value)),
					frappe.UniqueValidationError,
				)

	def validate_lost_reason(self):
		"""
		Validate the lost reason if the status is set to "Lost".
		"""
		if self.status and frappe.get_cached_value("CRM Lead Status", self.status, "type") == "Lost":
			if not self.lost_reason:
				frappe.throw(_("Please specify a reason for losing the lead."), frappe.ValidationError)
			elif self.lost_reason == "Other" and not self.lost_notes:
				frappe.throw(_("Please specify the reason for losing the lead."), frappe.ValidationError)
		if self.has_value_changed("status"):
			add_or_remove_lost_reason_section_in_sidepanel(self)

	def assign_agent(self, agent):
		if not agent:
			return

		assignees = self.get_assigned_users()
		if assignees:
			for assignee in assignees:
				if agent == assignee:
					# the agent is already set as an assignee
					return

		assign({"assign_to": [agent], "doctype": "CRM Lead", "name": self.name}, ignore_permissions=True)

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

	def create_contact(self, existing_contact=None, throw=True):
		if not self.lead_name:
			self.set_full_name()
			self.set_lead_name()

		existing_contact = existing_contact or self.contact_exists(throw)
		if existing_contact:
			self.update_lead_contact(existing_contact)
			return existing_contact

		contact = frappe.new_doc("Contact")
		contact.update(
			{
				"first_name": self.first_name or self.lead_name,
				"last_name": self.last_name,
				"salutation": self.salutation,
				"gender": self.gender,
				"designation": self.job_title,
				"company_name": self.organization,
				"image": self.image or "",
			}
		)

		if self.email:
			contact.append("email_ids", {"email_id": self.email, "is_primary": 1})

		if self.phone:
			contact.append("phone_nos", {"phone": self.phone, "is_primary_phone": 1})

		if self.mobile_no:
			contact.append("phone_nos", {"phone": self.mobile_no, "is_primary_mobile_no": 1})

		contact.insert(ignore_permissions=True)
		contact.reload()  # load changes by hooks on contact

		return contact.name

	def create_organization(self, existing_organization=None):
		if not self.organization and not existing_organization:
			return

		existing_organization = existing_organization or frappe.db.exists(
			"CRM Organization", {"organization_name": self.organization}
		)
		if existing_organization:
			self.db_set("organization", existing_organization)
			self.copy_enrichment_from_organization()
			return existing_organization

		organization = frappe.new_doc("CRM Organization")
		organization.update(
			{
				"organization_name": self.organization,
				"website": self.website,
				"territory": self.territory,
				"industry": self.industry,
				"annual_revenue": self.annual_revenue,
				"no_of_employees": self.no_of_employees,
			}
		)
		organization.insert(ignore_permissions=True)
		return organization.name

	def copy_enrichment_from_organization(self):
		"""Fill-empty copy of a linked enriched Organization's fields onto this Lead.

		Called when an existing (already-enriched) CRM Organization is linked. The
		shared helper mutates ``self`` in place (fill-empty, user data preserved);
		any filled native fields are then persisted with ``db_set`` to match this
		branch's already-saved flow. Best-effort -- never blocks the Lead save.
		"""
		from crm.domain_enrichment.cross_record import copy_enrichment_from_organization

		enriched_fields = (
			"organization_logo",
			"company_description",
			"industry",
			"linkedin",
			"twitter",
			"facebook",
		)
		before = {f: self.get(f) for f in enriched_fields if self.meta.has_field(f)}

		filled = copy_enrichment_from_organization(self)

		for fieldname, old_value in before.items():
			new_value = self.get(fieldname)
			if new_value != old_value:
				self.db_set(fieldname, new_value)
		return filled

	def update_lead_contact(self, contact):
		contact = frappe.get_cached_doc("Contact", contact)
		frappe.db.set_value(
			"CRM Lead",
			self.name,
			{
				"salutation": contact.salutation,
				"first_name": contact.first_name,
				"last_name": contact.last_name,
				"email": contact.email_id,
				"mobile_no": contact.mobile_no,
			},
		)

	def contact_exists(self, throw=True):
		email_exist = frappe.db.exists("Contact Email", {"email_id": self.email})
		phone_exist = frappe.db.exists("Contact Phone", {"phone": self.phone})
		mobile_exist = frappe.db.exists("Contact Phone", {"phone": self.mobile_no})

		doctype = "Contact Email" if email_exist else "Contact Phone"
		name = email_exist or phone_exist or mobile_exist

		if name:
			text = "Email" if email_exist else "Phone" if phone_exist else "Mobile No"
			data = self.email if email_exist else self.phone if phone_exist else self.mobile_no

			value = "{0}: {1}".format(text, data)

			contact = frappe.db.get_value(doctype, name, "parent")

			if throw:
				frappe.throw(
					_("Contact already exists with {0}").format(value),
					title=_("Contact Already Exists"),
				)
			return contact

		return False

	def create_deal(self, contact, organization, deal=None, check=None):
		new_deal = frappe.new_doc("CRM Deal")

		restricted_fieldtypes = [
			"Tab Break",
			"Section Break",
			"Column Break",
			"HTML",
			"Button",
			"Attach",
		]
		restricted_map_fields = [
			"name",
			"naming_series",
			"creation",
			"owner",
			"modified",
			"modified_by",
			"idx",
			"docstatus",
			"status",
			"email",
			"mobile_no",
			"phone",
			"sla",
			"sla_status",
			"response_by",
			"first_response_time",
			"first_responded_on",
			"communication_status",
			*STATUS_SOURCE_FIELDS,
			"sla_creation",
			"status_change_log",
		]

		for field in self.meta.fields:
			if field.fieldtype in restricted_fieldtypes:
				continue
			if field.fieldname in restricted_map_fields:
				continue

			fieldname = get_deal_fieldname(field, new_deal.meta)

			if fieldname:
				if fieldname == "organization":
					new_deal.update({fieldname: organization})
				else:
					new_deal.update({fieldname: self.get(field.fieldname)})

		new_deal.update(
			{
				"lead": self.name,
				"contacts": [{"contact": contact}],
			}
		)

		if self.first_responded_on:
			new_deal.update(
				{
					"sla_creation": self.sla_creation,
					"response_by": self.response_by,
					"sla_status": self.sla_status,
					"communication_status": self.communication_status,
					**{field: self.get(field) for field in STATUS_SOURCE_FIELDS},
					"first_response_time": self.first_response_time,
					"first_responded_on": self.first_responded_on,
				}
			)

		if check:
			# the lead took values from this contact and organization, also when `deal` replaces them
			check(new_deal)
		if deal:
			new_deal.update(without_server_set_fields(deal))

		new_deal.flags.copies_lead_sla = True
		if check:
			check(new_deal)
		new_deal.insert(ignore_permissions=True)

		if tags := DocTags(self.doctype).get_tags(self.name):
			DocTags(new_deal.doctype).update(new_deal.name, tags.split(","))

		for user in self.get_assigned_users():
			if user and user != new_deal.deal_owner:
				new_deal.assign_agent(user)

		# Each co-assignee ToDo makes its user the owner (newest owns), so restore the lead's owner.
		if new_deal.deal_owner:
			frappe.db.set_value(
				"CRM Deal", new_deal.name, "deal_owner", new_deal.deal_owner, update_modified=False
			)

		return new_deal.name

	def set_sla(self):
		"""
		Find an SLA to apply to the lead.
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

	def convert_to_deal(self, deal=None):
		return convert_to_deal(lead=self.name, doc=self, deal=deal)

	@staticmethod
	def get_non_filterable_fields():
		return ["converted"]

	@staticmethod
	def default_list_data():
		columns = [
			{
				"label": "Full Name",
				"type": "Data",
				"key": "lead_name",
				"width": "12rem",
			},
			{
				"label": "Organization",
				"type": "Link",
				"key": "organization",
				"options": "CRM Organization",
				"width": "10rem",
			},
			{
				"label": "Status",
				"type": "Link",
				"options": "CRM Lead Status",
				"key": "status",
				"width": "8rem",
			},
			{
				"label": "Email",
				"type": "Data",
				"key": "email",
				"width": "12rem",
			},
			{
				"label": "Mobile No.",
				"type": "Data",
				"key": "mobile_no",
				"width": "11rem",
			},
			{
				"label": "Assigned To",
				"type": "Text",
				"key": "_assign",
				"width": "10rem",
			},
			{
				"label": "Last Modified",
				"type": "Datetime",
				"key": "modified",
				"width": "8rem",
			},
		]
		rows = [
			"name",
			"lead_name",
			"organization",
			"status",
			"email",
			"mobile_no",
			"lead_owner",
			"first_name",
			"sla_status",
			"response_by",
			"first_response_time",
			"first_responded_on",
			"modified",
			"_assign",
			"image",
		]
		return {"columns": columns, "rows": rows}

	@staticmethod
	def default_kanban_settings():
		return {
			"column_field": "status",
			"title_field": "lead_name",
			"kanban_fields": '["organization", "email", "mobile_no", "_assign", "modified"]',
		}


@frappe.whitelist()
def convert_to_deal(
	lead: str,
	doc: Document | None = None,
	deal: str | dict | None = None,
	existing_contact: str | None = None,
	existing_organization: str | None = None,
	if_converted: str = "Fail",
):
	"""Convert a Lead into a Deal.

	`if_converted` decides what an already-converted Lead does: "Fail" (the default) refuses,
	"Return Existing" replays the first one - which is what makes an automation retry
	idempotent - and "Create" makes another Deal.
	"""
	validate_conversion_access(lead, doc)
	lead = lock_lead(lead)
	existing = existing_deal(lead.name)
	if existing and if_converted != "Create":
		return settle_converted(lead, existing, if_converted)
	if frappe.get_cached_value("CRM Lead Status", lead.status, "type") == "Lost":
		frappe.throw(_("Cannot convert a lead with status {0}").format(lead.status))

	if not is_trusted(doc):
		validate_status_workflow(lead)
		deal = {**get_permitted_values(frappe.parse_json(deal or {})), "lead": lead.name}
	contact = lead.create_contact(existing_contact, False)
	organization = lead.create_organization(existing_organization)
	new_deal = lead.create_deal(
		contact, organization, deal, None if is_trusted(doc) else check_user_permissions
	)
	mark_converted(lead)
	if is_whatsapp_installed():
		move_conversations("CRM Lead", lead.name, "CRM Deal", new_deal)
	emit_lead_converted(lead, new_deal, contact, organization)
	return new_deal


def validate_conversion_access(lead: str, doc: Document | None = None):
	if is_trusted(doc):
		return
	if not frappe.has_permission("CRM Lead", "write", lead):
		frappe.throw(_("Not allowed to convert Lead to Deal"), frappe.PermissionError)


def is_trusted(doc: Document | None) -> bool:
	return bool(doc and doc.flags.get("ignore_permissions"))


def get_permitted_values(values: dict) -> dict:
	"""The deal values the user's permission levels let them set."""
	deal = frappe.new_doc("CRM Deal")
	permlevels = {0, *deal.get_permlevel_access("write")}
	return {
		key: value
		for key, value in values.items()
		if not (field := deal.meta.get_field(key)) or field.permlevel in permlevels
	}


def check_user_permissions(deal: Document):
	"""The deal is saved without permission checks, as its owner can be someone else, so the user's
	own limits on every record it links to are checked here."""
	if not has_user_permission(deal, ptype="write"):
		frappe.throw(_("Not permitted"), frappe.PermissionError)


def lock_lead(lead: str):
	"""Serialize concurrent conversions of the same Lead before reading its state."""
	table = frappe.qb.DocType("CRM Lead")
	frappe.qb.from_(table).select(table.name).where(table.name == lead).for_update().run()
	return frappe.get_doc("CRM Lead", lead)


def existing_deal(lead: str) -> str | None:
	return frappe.db.get_value("CRM Deal", {"lead": lead}, "name")


def settle_converted(lead, deal: str, if_converted: str) -> str:
	if if_converted == "Fail":
		frappe.throw(_("Lead {0} is already converted to Deal {1}").format(lead.name, deal))
	return deal


def will_qualify(lead: Document) -> bool:
	return lead.status != "Qualified" and bool(frappe.db.exists("CRM Lead Status", "Qualified"))


def validate_status_workflow(lead: Document):
	"""mark_converted does not save the lead, so a Workflow on its status is checked here, before
	anything is created."""
	if not will_qualify(lead):
		return
	qualified = frappe.get_doc("CRM Lead", lead.name)
	qualified._doc_before_save = lead
	qualified.status = "Qualified"
	qualified._action = "save"
	qualified.validate_workflow()


def mark_converted(lead: Document):
	if will_qualify(lead):
		# no save: it would check fields that a conversion does not need
		lead._doc_before_save = frappe.get_doc("CRM Lead", lead.name)
		lead.status = "Qualified"
		add_status_change_log(lead)
		lead.update_child_table("status_change_log")
		lead.db_set("status", "Qualified")
	lead.db_set("converted", 1)
	if lead.sla and frappe.db.exists("CRM Communication Status", "Replied"):
		lead.db_set("communication_status", "Replied")


def get_deal_fieldname(field, deal_meta):
	mapped_fieldname = LEAD_DEAL_FIELD_MAP.get(field.fieldname)
	if mapped_fieldname:
		return mapped_fieldname if deal_meta.has_field(mapped_fieldname) else None
	if deal_meta.has_field(field.fieldname):
		return field.fieldname
	if not is_custom_field(field):
		return None
	return get_matching_custom_deal_field(field, deal_meta)


def get_matching_custom_deal_field(field, deal_meta):
	matches = [
		deal_field.fieldname for deal_field in deal_meta.fields if is_matching_custom_field(field, deal_field)
	]
	return matches[0] if len(matches) == 1 else None


def is_matching_custom_field(lead_field, deal_field):
	return (
		is_custom_field(deal_field)
		and lead_field.label == deal_field.label
		and lead_field.fieldtype == deal_field.fieldtype
	)


def is_custom_field(field):
	return bool(
		field.get("is_custom_field")
		or field.get("custom")
		or (field.fieldname or "").startswith("custom_")
		or field.name == f"{field.parent}-{field.fieldname}"
	)
