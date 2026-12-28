# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

"""What each role can still do beside the limits on forms, layouts, deals and assignments."""

import json

import frappe
from frappe.desk.form.assign_to import add as assign
from frappe.desk.form.assign_to import remove as unassign
from frappe.tests import IntegrationTestCase

from crm.api.activity.event import find_attendee_contact
from crm.api.deal import create_deal
from crm.api.lead import convert_to_deal
from crm.api.lists import get_views
from crm.api.lists.query import get_link_column_names
from crm.api.session import get_organizations

AGENT = "limits-agent@example.com"
MANAGER = "limits-manager@example.com"


class TestPermissionLimits(IntegrationTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		for email, role in ((AGENT, "Sales User"), (MANAGER, "Sales Manager")):
			if not frappe.db.exists("User", email):
				frappe.get_doc(
					doctype="User", email=email, first_name=email.split("@")[0], send_welcome_email=0
				).insert(ignore_permissions=True)
			frappe.get_doc("User", email).add_roles(role)

	def setUp(self):
		frappe.set_user("Administrator")
		self.lead = frappe.get_doc(doctype="CRM Lead", first_name="Limits", lead_owner=AGENT).insert()

	def tearDown(self):
		frappe.set_user("Administrator")

	def test_agent_makes_a_deal_for_another_owner(self):
		with self.set_user(AGENT):
			deal = create_deal({"organization_name": "Limits Org", "deal_owner": MANAGER, "deal_value": 5})
		values = frappe.db.get_value("CRM Deal", deal, ["deal_owner", "deal_value"])
		self.assertEqual(values, (MANAGER, 5))

	def test_agent_converts_their_lead(self):
		with self.set_user(AGENT):
			deal = convert_to_deal(self.lead.name, {"next_step": "Call", "deal_owner": MANAGER})
		values = frappe.db.get_value("CRM Deal", deal, ["lead", "next_step", "deal_owner"])
		self.assertEqual(values, (self.lead.name, "Call", MANAGER))

	def test_owner_and_assignee_remove_an_assignment(self):
		for remover in (AGENT, MANAGER):
			assign({"assign_to": [MANAGER], "doctype": "CRM Lead", "name": self.lead.name})
			with self.set_user(remover):
				unassign("CRM Lead", self.lead.name, MANAGER)
			filters = {"reference_name": self.lead.name, "allocated_to": MANAGER, "status": "Open"}
			self.assertFalse(frappe.db.exists("ToDo", filters))

	def test_owner_deletes_an_assignment_and_then_the_lead(self):
		assign({"assign_to": [MANAGER], "doctype": "CRM Lead", "name": self.lead.name})
		todo = frappe.db.get_value("ToDo", {"reference_name": self.lead.name, "allocated_to": MANAGER})
		frappe.db.set_value("ToDo", todo, "assigned_by", AGENT)
		with self.set_user(AGENT):
			frappe.delete_doc("ToDo", todo)
		self.assertFalse(frappe.db.exists("ToDo", todo))
		frappe.delete_doc("CRM Lead", self.lead.name)
		self.assertFalse(frappe.db.exists("CRM Lead", self.lead.name))

	def test_an_event_links_the_contact_the_user_can_read(self):
		email = "limits-attendee@example.com"
		contact = frappe.get_doc(
			doctype="Contact", first_name="Attendee", email_ids=[{"email_id": email, "is_primary": 1}]
		).insert()
		with self.set_user(AGENT):
			self.assertEqual(find_attendee_contact(frappe.new_doc("Event"), email), contact.name)

	def test_agent_makes_deals_for_an_existing_organization(self):
		with self.set_user(AGENT):
			first = create_deal({"organization_name": "Limits Org 3"})
			second = create_deal({"organization_name": "Limits Org 3"})
		organizations = {frappe.db.get_value("CRM Deal", deal, "organization") for deal in (first, second)}
		self.assertEqual(len(organizations), 1)

	def test_a_rule_unassigns_for_a_user_without_access(self):
		rule = frappe.get_doc(
			doctype="Assignment Rule",
			name="Limits Rule",
			unassign_condition="first_name == 'Limits'",
			description="Limits",
		)
		with self.set_user("Guest"):
			self.assertTrue(rule.clear_assignment(self.lead.as_dict()))
		self.assertFalse(frappe.db.exists("ToDo", {"reference_name": self.lead.name, "status": "Open"}))

	def test_manager_saves_a_layout_with_a_plain_condition(self):
		layout = [{"name": "one", "depends_on": 'eval:doc.status == "New"', "columns": []}]
		filters = {"dt": "CRM Lead", "type": "Side Panel"}
		with self.set_user(MANAGER):
			name = frappe.db.exists("CRM Fields Layout", filters)
			doc = frappe.get_doc("CRM Fields Layout", name) if name else frappe.new_doc("CRM Fields Layout")
			doc.update({**filters, "layout": json.dumps(layout)})
			doc.save()

	def test_manager_turns_the_hierarchy_on(self):
		frappe.db.set_single_value("FCRM Settings", "enable_sales_hierarchy", 0)
		with self.set_user(MANAGER):
			doc = frappe.get_doc("FCRM Settings")
			doc.enable_sales_hierarchy = 1
			doc.save()
		self.assertEqual(frappe.db.get_single_value("FCRM Settings", "enable_sales_hierarchy"), 1)

	def test_agent_reads_views_organizations_and_columns(self):
		organization = frappe.get_doc(doctype="CRM Organization", organization_name="Limits Org 2").insert()
		with self.set_user(AGENT):
			self.assertIsInstance(get_views(), list)
			self.assertIn(organization.name, [row.name for row in get_organizations()])
			statuses = get_link_column_names("CRM Lead", "CRM Lead Status", "status")
		self.assertEqual(len(statuses), frappe.db.count("CRM Lead Status"))

	def test_only_managers_change_statuses(self):
		for doctype, field in (("CRM Deal Status", "deal_status"), ("CRM Lead Status", "lead_status")):
			status = frappe.get_doc({"doctype": doctype, field: "Limits Status", "type": "Open"}).insert()
			with self.set_user(MANAGER):
				status.reload()
				status.color = "blue"
				status.save()
			self.assertEqual(frappe.db.get_value(doctype, status.name, "color"), "blue")
			with self.set_user(AGENT):
				self.assertTrue(frappe.has_permission(doctype, "read"))
				self.assertIn(status.name, frappe.get_list(doctype, pluck="name", limit=0))
				for ptype in ("create", "write", "delete"):
					self.assertFalse(frappe.has_permission(doctype, ptype), f"{doctype} {ptype}")

	def test_agent_moves_their_lead_to_another_status(self):
		with self.set_user(AGENT):
			self.lead.reload()
			self.lead.status = "Contacted"
			self.lead.save()
		self.assertEqual(frappe.db.get_value("CRM Lead", self.lead.name, "status"), "Contacted")
