# Copyright (c) 2022, Frappe Technologies Pvt. Ltd. and Contributors
# MIT License. See license.txt
import json

import click
import frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields
from frappe.permissions import add_permission, update_permission_property

from crm.domain_enrichment.install import seed_default_rules_and_mappings
from crm.fcrm.doctype.crm_dashboard.crm_dashboard import create_default_manager_dashboard
from crm.fcrm.doctype.crm_view_settings.site_defaults import create_site_default_views
from crm.permissions.data_import import CRM_IMPORT_DOCTYPES


def before_install():
	pass


def mark_setup_started():
	"""Mark a new site, so it may offer the Flow-led setup. Kept out of `after_install`,
	which "Restore defaults" runs again on old sites."""
	frappe.db.set_single_value("FCRM Settings", "setup_started_on", frappe.utils.now_datetime())


def after_app_install(app_name: str) -> None:
	"""WhatsApp is optional. A site that adds it after CRM already ran the patches that
	set it up, while it was missing, so they run again here."""
	if app_name == "insights":
		add_insights_roles()
	if app_name != "whatsapp":
		return

	from crm.api.whatsapp import add_roles
	from crm.patches.v1_0.backfill_whatsapp_interaction_timestamps import (
		execute as backfill_whatsapp_interaction_timestamps,
	)
	from crm.patches.v1_0.keep_whatsapp_chats_on_one_record import (
		execute as keep_whatsapp_chats_on_one_record,
	)
	from crm.patches.v1_0.migrate_from_frappe_whatsapp import execute as migrate_from_frappe_whatsapp

	add_roles()
	migrate_from_frappe_whatsapp()
	backfill_whatsapp_interaction_timestamps()
	keep_whatsapp_chats_on_one_record()


def add_insights_roles() -> None:
	"""The CRM dashboard reads Insights doctypes: System Managers get Insights Admin, other desk users
	Insights User. A Role Profile decides its users' roles, so those users are left alone."""
	from frappe.utils.user import get_system_managers

	admins = {"Administrator", *get_system_managers(only_name=True)}
	users = frappe.get_all(
		"User",
		filters={"enabled": 1, "user_type": "System User", "name": ["!=", "Guest"]},
		pluck="name",
	)
	for name in users:
		user = frappe.get_doc("User", name)
		if user.get("role_profiles") or user.get("role_profile_name"):
			continue
		role = "Insights Admin" if name in admins else "Insights User"
		if role not in [row.role for row in user.roles]:
			# A removed app can leave its deleted roles on a user, which would fail the save and the migrate
			user.flags.ignore_links = True
			user.add_roles(role)


def after_install(force=False):
	add_default_lead_statuses()
	add_default_deal_statuses()
	add_default_communication_statuses()
	add_property_setter()
	add_email_template_custom_fields()
	add_email_account_custom_field()
	add_web_form_custom_fields()
	add_default_industries()
	add_default_lead_sources()
	add_default_lost_reasons()
	add_default_quick_filters()
	add_standard_dropdown_items()
	add_user_email_subject_fields()
	add_default_availability_statuses()
	add_availability_user_fields()
	create_default_manager_dashboard(force)
	create_assignment_rule_custom_fields()
	add_assignment_rule_property_setters()
	add_data_import_permissions()
	add_automation_flow_permissions()
	add_sales_manager_settings_permissions()
	seed_default_rules_and_mappings()
	add_assignment_index()
	create_site_default_views()
	frappe.db.commit()  # persist seeded defaults, also run from restore_defaults  # nosemgrep


def add_default_lead_statuses():
	statuses = {
		"New": {
			"color": "gray",
			"type": "Open",
			"position": 1,
		},
		"Contacted": {
			"color": "orange",
			"type": "Ongoing",
			"position": 2,
		},
		"Nurture": {
			"color": "blue",
			"type": "Ongoing",
			"position": 3,
		},
		"Qualified": {
			"color": "green",
			"type": "Won",
			"position": 4,
		},
		"Converted": {
			"color": "teal",
			"type": "Won",
			"position": 5,
		},
		"Unqualified": {
			"color": "red",
			"type": "Lost",
			"position": 6,
		},
		"Junk": {
			"color": "purple",
			"type": "Lost",
			"position": 7,
		},
	}

	for status in statuses:
		if frappe.db.exists("CRM Lead Status", status):
			continue

		doc = frappe.new_doc("CRM Lead Status")
		doc.lead_status = status
		doc.color = statuses[status]["color"]
		doc.type = statuses[status]["type"]
		doc.position = statuses[status]["position"]
		doc.insert()


def add_default_deal_statuses():
	statuses = {
		"Qualification": {
			"color": "gray",
			"type": "Open",
			"probability": 10,
			"position": 1,
		},
		"Demo/Making": {
			"color": "orange",
			"type": "Ongoing",
			"probability": 25,
			"position": 2,
		},
		"Proposal/Quotation": {
			"color": "blue",
			"type": "Ongoing",
			"probability": 50,
			"position": 3,
		},
		"Negotiation": {
			"color": "yellow",
			"type": "Ongoing",
			"probability": 70,
			"position": 4,
		},
		"Ready to Close": {
			"color": "purple",
			"type": "Ongoing",
			"probability": 90,
			"position": 5,
		},
		"Won": {
			"color": "green",
			"type": "Won",
			"probability": 100,
			"position": 6,
		},
		"Lost": {
			"color": "red",
			"type": "Lost",
			"probability": 0,
			"position": 7,
		},
	}

	for status in statuses:
		if frappe.db.exists("CRM Deal Status", status):
			continue

		doc = frappe.new_doc("CRM Deal Status")
		doc.deal_status = status
		doc.color = statuses[status]["color"]
		doc.type = statuses[status]["type"]
		doc.probability = statuses[status]["probability"]
		doc.position = statuses[status]["position"]
		doc.insert()


def add_default_communication_statuses():
	statuses = ["Open", "Replied"]

	for status in statuses:
		if frappe.db.exists("CRM Communication Status", status):
			continue

		doc = frappe.new_doc("CRM Communication Status")
		doc.status = status
		doc.insert()


def add_property_setter():
	if not frappe.db.exists("Property Setter", {"name": "Contact-main-search_fields"}):
		doc = frappe.new_doc("Property Setter")
		doc.doctype_or_field = "DocType"
		doc.doc_type = "Contact"
		doc.property = "search_fields"
		doc.property_type = "Data"
		doc.value = "email_id"
		doc.insert()


def add_email_template_custom_fields():
	meta = frappe.get_meta("Email Template")

	fields = [
		{
			"default": "0",
			"fieldname": "enabled",
			"fieldtype": "Check",
			"label": "Enabled",
			"insert_after": "",
		},
		{
			"fieldname": "reference_doctype",
			"fieldtype": "Link",
			"label": "Doctype",
			"options": "DocType",
			"insert_after": "enabled",
		},
	]

	fields = [field for field in fields if not meta.has_field(field["fieldname"])]
	if not fields:
		return

	click.secho("* Installing Custom Fields in Email Template")
	create_custom_fields({"Email Template": fields})
	frappe.clear_cache(doctype="Email Template")


def add_email_account_custom_field():
	if not frappe.get_meta("Email Account").has_field("create_lead_from_incoming_email"):
		click.secho("* Installing Custom Fields in Email Account")

		create_custom_fields(
			{
				"Email Account": [
					{
						"default": "0",
						"fieldname": "create_lead_from_incoming_email",
						"fieldtype": "Check",
						"label": "Create Lead from Incoming Emails",
						"description": "Automatically create a lead when an incoming email is received from an unknown contact",
						"insert_after": "create_contact",
					}
				]
			}
		)

		frappe.clear_cache(doctype="Email Account")


def add_web_form_custom_fields():
	"""CRM's own fields on the native Web Form.

	- `crm_published`: separate publish flag so CRM forms are served only by the
	  CRM's own public page (and never rendered by the framework's web form page).
	  The native `published` is always left 0.
	- `crm_hidden_defaults`: JSON of doctype-mandatory fields the author removed
	  from the visible form, with the default value to apply on submission so the
	  target record can still be created.
	"""
	meta = frappe.get_meta("Web Form")
	if meta.has_field("crm_published") and meta.has_field("crm_hidden_defaults"):
		return
	click.secho("* Installing Custom Fields in Web Form")
	create_custom_fields(
		{
			"Web Form": [
				{
					"default": "0",
					"fieldname": "crm_published",
					"fieldtype": "Check",
					"label": "CRM Published",
					"insert_after": "published",
					"hidden": 1,
				},
				{
					"fieldname": "crm_hidden_defaults",
					"fieldtype": "Long Text",
					"label": "CRM Hidden Field Defaults",
					"insert_after": "crm_published",
					"hidden": 1,
				},
			]
		}
	)
	frappe.clear_cache(doctype="Web Form")


def add_default_industries():
	industries = [
		"Accounting",
		"Advertising",
		"Aerospace",
		"Agriculture",
		"Airline",
		"Apparel & Accessories",
		"Automotive",
		"Banking",
		"Biotechnology",
		"Broadcasting",
		"Brokerage",
		"Chemical",
		"Computer",
		"Consulting",
		"Consumer Products",
		"Cosmetics",
		"Defense",
		"Department Stores",
		"Education",
		"Electronics",
		"Energy",
		"Entertainment & Leisure, Executive Search",
		"Financial Services",
		"Food",
		"Beverage & Tobacco",
		"Grocery",
		"Health Care",
		"Internet Publishing",
		"Investment Banking",
		"Legal",
		"Manufacturing",
		"Motion Picture & Video",
		"Music",
		"Newspaper Publishers",
		"Online Auctions",
		"Pension Funds",
		"Pharmaceuticals",
		"Private Equity",
		"Publishing",
		"Real Estate",
		"Retail & Wholesale",
		"Securities & Commodity Exchanges",
		"Service",
		"Soap & Detergent",
		"Software",
		"Sports",
		"Technology",
		"Telecommunications",
		"Television",
		"Transportation",
		"Venture Capital",
	]

	for industry in industries:
		if frappe.db.exists("CRM Industry", industry):
			continue

		doc = frappe.new_doc("CRM Industry")
		doc.industry = industry
		doc.insert()


def add_default_lead_sources():
	lead_sources = [
		"Email",
		"Existing Customer",
		"Reference",
		"Advertisement",
		"Cold Calling",
		"Exhibition",
		"Supplier Reference",
		"Mass Mailing",
		"Customer's Vendor",
		"Campaign",
		"Walk In",
		"Facebook",
		"Website",
		"Web Form",
		"WhatsApp",
	]

	for source in lead_sources:
		if frappe.db.exists("CRM Lead Source", source):
			continue

		doc = frappe.new_doc("CRM Lead Source")
		doc.source_name = source
		doc.insert()


def add_default_lost_reasons():
	lost_reasons = [
		{
			"reason": "Pricing",
			"description": "The prospect found the pricing to be too high or not competitive.",
		},
		{"reason": "Competition", "description": "The prospect chose a competitor's product or service."},
		{
			"reason": "Budget Constraints",
			"description": "The prospect did not have the budget to proceed with the purchase.",
		},
		{
			"reason": "Missing Features",
			"description": "The prospect felt that the product or service was missing key features they needed.",
		},
		{
			"reason": "Long Sales Cycle",
			"description": "The sales process took too long, leading to loss of interest.",
		},
		{
			"reason": "No Decision-Maker",
			"description": "The prospect was not the decision-maker and could not proceed.",
		},
		{"reason": "Unresponsive Prospect", "description": "The prospect did not respond to follow-ups."},
		{"reason": "Poor Fit", "description": "The prospect was not a good fit for the product or service."},
		{"reason": "Other", "description": ""},
	]

	for reason in lost_reasons:
		if frappe.db.exists("CRM Lost Reason", reason["reason"]):
			continue

		doc = frappe.new_doc("CRM Lost Reason")
		doc.lost_reason = reason["reason"]
		doc.description = reason["description"]
		doc.insert()


def add_default_quick_filters():
	quick_filters = {
		"CRM Lead": ["lead_name", "email", "organization", "status", "source"],
		"CRM Deal": ["organization", "status", "probability", "email"],
		"Contact": ["status", "email_id", "phone"],
		"CRM Organization": ["organization_name", "no_of_employees", "territory", "industry"],
		"CRM Task": ["title", "priority", "assigned_to", "status", "due_date"],
		"CRM Call Log": ["telephony_medium", "type", "status", "from", "to"],
		"Data Import": ["name", "reference_doctype", "status"],
	}

	for quick_filter in quick_filters:
		if frappe.db.exists("CRM Global Settings", {"dt": quick_filter}):
			continue

		doc = frappe.new_doc("CRM Global Settings")
		doc.dt = quick_filter
		doc.json = json.dumps(quick_filters[quick_filter])
		doc.insert()


def add_standard_dropdown_items():
	crm_settings = frappe.get_single("FCRM Settings")

	# don't add dropdown items if they're already present
	if crm_settings.dropdown_items:
		return

	crm_settings.dropdown_items = []

	for item in frappe.get_hooks("standard_dropdown_items"):
		crm_settings.append("dropdown_items", item)

	crm_settings.save()


def add_user_email_subject_fields():
	"""Each user's default subject for new emails from a lead or deal."""
	meta = frappe.get_meta("User")

	fields = [
		{
			"fieldname": "crm_lead_email_subject",
			"fieldtype": "Data",
			"label": "Lead Email Subject",
			"insert_after": "email_signature",
		},
		{
			"fieldname": "crm_deal_email_subject",
			"fieldtype": "Data",
			"label": "Deal Email Subject",
			"insert_after": "crm_lead_email_subject",
		},
	]

	fields = [field for field in fields if not meta.has_field(field["fieldname"])]
	if not fields:
		return

	click.secho("* Installing Custom Fields in User")
	create_custom_fields({"User": fields})
	frappe.clear_cache(doctype="User")


def add_default_availability_statuses():
	statuses = [
		{"availability_status": "Active", "category": "Active", "color": "green", "position": 1},
		{"availability_status": "Away", "category": "Away", "color": "amber", "position": 2},
		{"availability_status": "Unavailable", "category": "Unavailable", "color": "red", "position": 3},
	]
	for status in statuses:
		if not frappe.db.exists("CRM Availability Status", status["availability_status"]):
			frappe.get_doc({"doctype": "CRM Availability Status", **status}).insert(ignore_permissions=True)


def add_availability_user_fields():
	"""Each user's availability, used by assignment rules and shown next to their avatar."""
	meta = frappe.get_meta("User")

	fields = [
		{
			"fieldname": "crm_availability",
			"fieldtype": "Link",
			"options": "CRM Availability Status",
			"label": "CRM Availability",
			"insert_after": "crm_deal_email_subject",
		},
		{
			"fieldname": "crm_availability_changed_on",
			"fieldtype": "Datetime",
			"label": "CRM Availability Changed On",
			"read_only": 1,
			"insert_after": "crm_availability",
		},
		{
			"fieldname": "crm_availability_changed_by",
			"fieldtype": "Link",
			"options": "User",
			"label": "CRM Availability Changed By",
			"read_only": 1,
			"insert_after": "crm_availability_changed_on",
		},
	]

	fields = [field for field in fields if not meta.has_field(field["fieldname"])]
	if not fields:
		return

	click.secho("* Installing Custom Fields in User")
	create_custom_fields({"User": fields})
	frappe.clear_cache(doctype="User")


def add_assignment_index():
	# ToDo is a framework doctype, so its index for CRM's assignment lookups is added here
	frappe.db.add_index("ToDo", ["reference_type", "status", "allocated_to", "reference_name"])


def add_assignment_rule_property_setters():
	"""Add a property setter to the Assignment Rule DocType for assign_condition and unassign_condition."""

	default_fields = {
		"doctype": "Property Setter",
		"doctype_or_field": "DocField",
		"doc_type": "Assignment Rule",
		"property_type": "Data",
		"is_system_generated": 1,
	}

	if not frappe.db.exists("Property Setter", {"name": "Assignment Rule-assign_condition-depends_on"}):
		frappe.get_doc(
			{
				**default_fields,
				"name": "Assignment Rule-assign_condition-depends_on",
				"field_name": "assign_condition",
				"property": "depends_on",
				"value": "eval: !doc.assign_condition_json",
			}
		).insert()
	else:
		frappe.db.set_value(
			"Property Setter",
			{"name": "Assignment Rule-assign_condition-depends_on"},
			"value",
			"eval: !doc.assign_condition_json",
		)
	if not frappe.db.exists("Property Setter", {"name": "Assignment Rule-unassign_condition-depends_on"}):
		frappe.get_doc(
			{
				**default_fields,
				"name": "Assignment Rule-unassign_condition-depends_on",
				"field_name": "unassign_condition",
				"property": "depends_on",
				"value": "eval: !doc.unassign_condition_json",
			}
		).insert()
	else:
		frappe.db.set_value(
			"Property Setter",
			{"name": "Assignment Rule-unassign_condition-depends_on"},
			"value",
			"eval: !doc.unassign_condition_json",
		)


def create_assignment_rule_custom_fields():
	if not frappe.get_meta("Assignment Rule").has_field("assign_condition_json"):
		click.secho("* Installing Custom Fields in Assignment Rule")

		create_custom_fields(
			{
				"Assignment Rule": [
					{
						"description": "Autogenerated field by CRM App",
						"fieldname": "assign_condition_json",
						"fieldtype": "Code",
						"label": "Assign Condition JSON",
						"insert_after": "assign_condition",
						"depends_on": "eval: doc.assign_condition_json",
					},
					{
						"description": "Autogenerated field by CRM App",
						"fieldname": "unassign_condition_json",
						"fieldtype": "Code",
						"label": "Unassign Condition JSON",
						"insert_after": "unassign_condition",
						"depends_on": "eval: doc.unassign_condition_json",
					},
				],
			}
		)

		frappe.clear_cache(doctype="Assignment Rule")


DATA_IMPORT_PERMS = {
	"Sales Manager": ("write", "create", "delete"),
	"Sales User": ("write", "create"),
}


def add_data_import_permissions():
	for role, ptypes in DATA_IMPORT_PERMS.items():
		if not frappe.db.exists("Custom DocPerm", {"parent": "Data Import", "role": role, "permlevel": 0}):
			add_permission("Data Import", role, 0)
			for ptype in ptypes:
				update_permission_property("Data Import", role, 0, ptype, 1)

		# CRM doctypes grant import in their JSON, but custom perms on a site override it
		customized = [dt for dt in CRM_IMPORT_DOCTYPES if frappe.db.exists("Custom DocPerm", {"parent": dt})]
		for doctype in ("Contact", *customized):
			update_permission_property(doctype, role, 0, "import", 1)


AUTOMATION_PERMS = {
	"Automation Flow": {"Sales Manager": ("write", "create", "delete", "if_owner")},
	"Automation Run": {"Sales Manager": ()},
}


def add_automation_flow_permissions():
	for doctype, roles in AUTOMATION_PERMS.items():
		if not frappe.db.exists("DocType", doctype):
			# the automation engine is not part of every frappe version CRM runs on
			continue
		for role, ptypes in roles.items():
			if frappe.db.exists("Custom DocPerm", {"parent": doctype, "role": role, "permlevel": 0}):
				continue
			add_permission(doctype, role, 0)
			for ptype in ptypes:
				update_permission_property(doctype, role, 0, ptype, 1)


SALES_MANAGER_SETTINGS_DOCTYPES = ("Assignment Rule", "Email Account", "Email Template")


def add_sales_manager_settings_permissions():
	"""Sales Managers manage these in CRM settings. A permission the site already set for the role is kept."""
	for doctype in SALES_MANAGER_SETTINGS_DOCTYPES:
		if frappe.db.exists("Custom DocPerm", {"parent": doctype, "role": "Sales Manager", "permlevel": 0}):
			continue
		add_permission(doctype, "Sales Manager", 0)
		for ptype in ("write", "create", "delete"):
			update_permission_property(doctype, "Sales Manager", 0, ptype, 1)
