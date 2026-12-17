# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from crm.api.settings.ui import permitted_doctype_query
from crm.automation.actions import SendCRMNotification, SendEmailToRecord
from crm.install import add_automation_flow_permissions

FRAPPE_LIMITS_AUTHORS = "crm.permissions.automation_flow.engine_limits_authors"


def make_user(email, role):
	if not frappe.db.exists("User", email):
		frappe.get_doc(
			{"doctype": "User", "email": email, "first_name": role, "send_welcome_email": 0}
		).insert(ignore_permissions=True)
	frappe.get_doc("User", email).add_roles(role)
	return email


def new_flow(run_as="Triggering User", actions=None):
	return frappe.get_doc(
		{
			"doctype": "Automation Flow",
			"title": "Test perms flow",
			"trigger_type": "Doc Updated",
			"document_type": "CRM Lead",
			"run_as": run_as,
			"actions": actions or [],
		}
	)


def step(action_type, params):
	return {"step_type": "Action", "action_type": action_type, "params": frappe.as_json(params)}


class TestAutomationFlowPermissions(IntegrationTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		add_automation_flow_permissions()
		cls.manager = make_user("automation-manager@perms.test", "Sales Manager")
		cls.sales_user = make_user("automation-user@perms.test", "Sales User")

	def tearDown(self):
		frappe.set_user("Administrator")

	def test_sales_manager_flow_runs_as_themselves(self):
		frappe.set_user(self.manager)
		for run_as in ("Triggering User", "Document Owner", "Automation User"):
			flow = new_flow(run_as).insert()
			self.assertEqual((flow.run_as, flow.automation_user), ("Automation User", self.manager))

	def test_sales_manager_cannot_add_step_beyond_own_permissions(self):
		frappe.set_user(self.manager)
		make_admin = step("CreateDocument", {"doctype": "User", "values": {"email": "x@perms.test"}})
		with self.assertRaises(frappe.PermissionError):
			new_flow(actions=[make_admin]).insert()

	def test_shared_record_does_not_grant_step_permission(self):
		frappe.share.add(
			"User", self.sales_user, self.manager, write=1, flags={"ignore_share_permission": True}
		)
		frappe.set_user(self.manager)
		self.assertTrue(frappe.has_permission("User", "write"))
		flow = new_flow(actions=[step("SetFieldValue", {"field": "first_name", "value": "x"})])
		flow.document_type = "User"
		with self.assertRaises(frappe.PermissionError):
			flow.insert()

	def test_sales_manager_cannot_send_email_as_someone_else(self):
		frappe.set_user(self.manager)
		email = step("SendCRMEmail", {"subject": "Hi", "sender": "Administrator"})
		with self.assertRaises(frappe.PermissionError):
			new_flow(actions=[email]).insert()

	def test_sales_manager_can_send_email_as_themselves(self):
		frappe.set_user(self.manager)
		new_flow(actions=[step("SendCRMEmail", {"subject": "Hi", "sender": self.manager})]).insert()

	def test_non_admin_flow_cannot_send_as_another_user_at_run_time(self):
		flow = frappe._dict(name="AUTO-TEST", owner=self.manager, modified_by=self.manager)
		frappe.set_user(self.manager)
		with self.assertRaises(frappe.PermissionError):
			SendEmailToRecord()._sender({"sender": "Administrator"}, {"rule": flow})
		self.assertEqual(SendEmailToRecord()._sender({"sender": self.manager}, {"rule": flow}), self.manager)

	def test_admin_flow_keeps_its_chosen_sender(self):
		flow = frappe._dict(name="AUTO-TEST", owner="Administrator", modified_by="Administrator")
		frappe.set_user(self.sales_user)
		self.assertEqual(
			SendEmailToRecord()._sender({"sender": "Administrator"}, {"rule": flow}), "Administrator"
		)

	def test_non_admin_flow_email_template_gets_plain_values(self):
		lead = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Perm"}).insert()
		flow = frappe._dict(name="AUTO-TEST", owner=self.manager, modified_by=self.manager)
		self.email_template("Hi {{ doc.first_name }}")
		subject, _message = SendEmailToRecord()._content(lead, {"email_template": "Perms"}, {"rule": flow})
		self.assertEqual(subject, "Hi Perm")
		self.email_template("{{ doc.get_title() }}")
		with self.assertRaises(Exception):
			SendEmailToRecord()._content(lead, {"email_template": "Perms"}, {"rule": flow})

	def test_send_steps_need_only_what_they_use(self):
		self.assertEqual(SendCRMNotification.required_permission, "read")
		self.assertEqual(SendEmailToRecord.required_permission, "email")
		self.assertTrue(SendEmailToRecord().permitted("CRM Lead", self.manager))

	def test_sales_manager_cannot_add_a_script_step(self):
		frappe.set_user(self.manager)
		with self.assertRaises((frappe.PermissionError, frappe.ValidationError)):
			new_flow(actions=[step("RunScript", {"server_script": "anything"})]).insert()

	def test_non_admin_cannot_save_a_flow_when_frappe_does_not_limit_authors(self):
		frappe.set_user(self.manager)
		with patch(FRAPPE_LIMITS_AUTHORS, return_value=False), self.assertRaises(frappe.PermissionError):
			new_flow().insert()

	def test_system_manager_can_save_a_flow_when_frappe_does_not_limit_authors(self):
		with patch(FRAPPE_LIMITS_AUTHORS, return_value=False):
			new_flow().insert()

	def test_email_step_runs_on_a_frappe_that_does_not_limit_authors(self):
		from frappe.automation_engine.actions import base

		lead = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Perm"}).insert()
		self.email_template("{{ doc.get_title() }}")
		self.addCleanup(setattr, base, "is_trusted_flow", base.is_trusted_flow)
		del base.is_trusted_flow
		flow = frappe._dict(name="AUTO-TEST", owner="Administrator", modified_by="Administrator")
		frappe.set_user(self.sales_user)
		self.assertEqual(
			SendEmailToRecord()._sender({"sender": "Administrator"}, {"rule": flow}), "Administrator"
		)
		subject, _message = SendEmailToRecord()._content(lead, {"email_template": "Perms"}, {"rule": flow})
		self.assertEqual(subject, lead.get_title())

	def test_doctype_picker_lists_what_the_roles_allow(self):
		frappe.set_user(self.manager)
		for ptype in ("read", "create"):
			rows = permitted_doctype_query("DocType", "", "name", 0, 500, {"ptype": ptype})
			self.assertIn(["CRM Lead"], rows)
			self.assertNotIn(["Server Script"], rows)
		self.assertEqual(permitted_doctype_query("DocType", "crm lead", "name", 0, 1, None), [["CRM Lead"]])

	def test_doctype_picker_works_through_link_search(self):
		from frappe.desk.search import search_link

		frappe.set_user(self.manager)
		found = search_link("DocType", "CRM Lea", query="crm.api.settings.ui.permitted_doctype_query")
		self.assertIn("CRM Lead", [row["value"] for row in found])

	def test_sales_manager_can_add_step_within_own_permissions(self):
		frappe.set_user(self.manager)
		new_flow(actions=[step("SetFieldValue", {"field": "status", "value": "Contacted"})]).insert()

	def test_sales_manager_can_delete_only_own_flow(self):
		admin_flow = new_flow().insert()
		frappe.set_user(self.manager)
		own_flow = new_flow().insert()
		self.assertTrue(frappe.has_permission("Automation Flow", "delete", own_flow))
		self.assertFalse(frappe.has_permission("Automation Flow", "delete", admin_flow))

	def test_sales_manager_cannot_edit_others_flow(self):
		flow = new_flow().insert()
		frappe.set_user(self.manager)
		self.assertFalse(frappe.has_permission("Automation Flow", "read", flow))
		self.assertFalse(frappe.has_permission("Automation Flow", "write", flow))

	def test_sales_manager_sees_only_runs_of_own_flows(self):
		admin_run = self.make_run(new_flow().insert())
		frappe.set_user(self.manager)
		own_run = self.make_run(new_flow().insert())
		runs = frappe.get_list("Automation Run", pluck="name")
		self.assertIn(own_run.name, runs)
		self.assertNotIn(admin_run.name, runs)
		self.assertTrue(frappe.has_permission("Automation Run", "read", own_run))
		self.assertFalse(frappe.has_permission("Automation Run", "read", admin_run))

	def test_sales_user_has_no_access(self):
		flow = new_flow().insert()
		frappe.set_user(self.sales_user)
		self.assertFalse(frappe.has_permission("Automation Flow", "read", flow))
		self.assertFalse(frappe.has_permission("Automation Flow", "create"))

	def test_system_manager_keeps_chosen_run_as(self):
		self.assertEqual(new_flow("Triggering User").insert().run_as, "Triggering User")

	def test_install_skips_a_doctype_this_frappe_does_not_have(self):
		with patch.dict(
			"crm.install.AUTOMATION_PERMS", {"No Such DocType": {"Sales Manager": ()}}, clear=True
		):
			add_automation_flow_permissions()

	def test_install_is_idempotent(self):
		add_automation_flow_permissions()
		rows = frappe.get_all(
			"Custom DocPerm", filters={"parent": "Automation Flow", "role": "Sales Manager", "permlevel": 0}
		)
		self.assertEqual(len(rows), 1)

	def email_template(self, subject):
		if frappe.db.exists("Email Template", "Perms"):
			frappe.delete_doc("Email Template", "Perms", force=True)
		frappe.get_doc(
			{"doctype": "Email Template", "name": "Perms", "subject": subject, "response": "x"}
		).insert()

	def make_run(self, flow):
		return frappe.get_doc(
			{"doctype": "Automation Run", "automation": flow.name, "status": "Success"}
		).insert(ignore_permissions=True)
