# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe.tests import IntegrationTestCase

from crm.install import add_automation_flow_permissions


def make_user(email, role):
	if not frappe.db.exists("User", email):
		frappe.get_doc(
			{"doctype": "User", "email": email, "first_name": role, "send_welcome_email": 0}
		).insert(ignore_permissions=True)
	frappe.get_doc("User", email).add_roles(role)
	return email


def new_flow(run_as):
	return frappe.get_doc(
		{
			"doctype": "Automation Flow",
			"title": "Test perms flow",
			"trigger_type": "Doc Created",
			"document_type": "CRM Lead",
			"run_as": run_as,
		}
	)


class TestAutomationFlowPermissions(IntegrationTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		add_automation_flow_permissions()
		cls.manager = make_user("automation-manager@perms.test", "Sales Manager")
		cls.sales_user = make_user("automation-user@perms.test", "Sales User")

	def tearDown(self):
		frappe.set_user("Administrator")

	def test_sales_manager_can_create_flow(self):
		frappe.set_user(self.manager)
		flow = new_flow("Triggering User").insert()
		self.assertTrue(frappe.has_permission("Automation Flow", "write", flow))
		self.assertTrue(frappe.has_permission("Automation Run", "read"))

	def test_sales_manager_cannot_run_flow_as_automation_user(self):
		frappe.set_user(self.manager)
		with self.assertRaises(frappe.PermissionError):
			new_flow("Automation User").insert()

	def test_sales_manager_cannot_save_existing_automation_user_flow(self):
		flow = new_flow("Automation User").insert()
		frappe.set_user(self.manager)
		flow.reload()
		flow.title = "Edited"
		with self.assertRaises(frappe.PermissionError):
			flow.save()

	def test_sales_user_can_read_but_not_create(self):
		flow = new_flow("Triggering User").insert()
		frappe.set_user(self.sales_user)
		self.assertTrue(frappe.has_permission("Automation Flow", "read", flow))
		self.assertFalse(frappe.has_permission("Automation Flow", "create"))
		self.assertFalse(frappe.has_permission("Automation Flow", "write", flow))

	def test_system_manager_can_run_flow_as_automation_user(self):
		new_flow("Automation User").insert()

	def test_install_is_idempotent(self):
		add_automation_flow_permissions()
		rows = frappe.get_all(
			"Custom DocPerm", filters={"parent": "Automation Flow", "role": "Sales Manager", "permlevel": 0}
		)
		self.assertEqual(len(rows), 1)
