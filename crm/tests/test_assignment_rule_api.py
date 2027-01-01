import frappe
from frappe.tests import IntegrationTestCase

<<<<<<< HEAD
from crm.api.assignment_rule import duplicate_assignment_rule, get_assignment_rules_list
=======
from crm.api.settings import duplicate_assignment_rule, get_assignment_rules_list
<<<<<<< HEAD
from crm.install import add_assignment_rule_permissions
>>>>>>> c5e52f4 (test: sales managers manage assignment rules)
=======
from crm.install import add_sales_manager_settings_permissions
>>>>>>> 24eea37 (test: use the renamed permission setup)

SALES_USER = "assignment.rule.agent@example.com"
SALES_MANAGER = "assignment.rule.manager@example.com"
RULE = "Test CRM Assignment Rule"


class TestAssignmentRuleAPI(IntegrationTestCase):
	def setUp(self):
		for email, role in ((SALES_USER, "Sales User"), (SALES_MANAGER, "Sales Manager")):
			if not frappe.db.exists("User", email):
				frappe.get_doc(
					{"doctype": "User", "email": email, "first_name": "Agent", "send_welcome_email": 0}
				).insert(ignore_permissions=True)
			frappe.get_doc("User", email).add_roles(role)
		add_sales_manager_settings_permissions()
		if not frappe.db.exists("Assignment Rule", RULE):
			frappe.get_doc(
				{
					"doctype": "Assignment Rule",
					"name": RULE,
					"document_type": "CRM Lead",
					"rule": "Round Robin",
					"assign_condition": "status == 'New'",
					"users": [{"user": "Administrator"}],
					"assignment_days": [{"day": "Monday"}],
				}
			).insert(ignore_permissions=True)

	def tearDown(self):
		frappe.set_user("Administrator")

	def test_list_refuses_users_without_read(self):
		frappe.set_user(SALES_USER)
		with self.assertRaises(frappe.PermissionError):
			get_assignment_rules_list()

	def test_duplicate_refuses_users_without_read(self):
		frappe.set_user(SALES_USER)
		with self.assertRaises(frappe.PermissionError):
			duplicate_assignment_rule(RULE, "Copy")

	def test_list_allows_system_manager(self):
		self.assertIsInstance(get_assignment_rules_list(), list)

	def test_sales_manager_manages_rules(self):
		frappe.set_user(SALES_MANAGER)
		self.assertIn(RULE, [rule["name"] for rule in get_assignment_rules_list()])
		rule = frappe.get_doc("Assignment Rule", RULE)
		rule.check_permission("read")
		rule.description = "Edited by a manager"
		rule.save()
		copy = duplicate_assignment_rule(RULE, "Test CRM Assignment Rule Copy")
		frappe.delete_doc("Assignment Rule", copy["name"])
		self.assertFalse(frappe.db.exists("Assignment Rule", copy["name"]))

	def test_permissions_keep_what_the_site_set(self):
		perm = {"parent": "Assignment Rule", "role": "Sales Manager", "permlevel": 0}
		frappe.db.set_value("Custom DocPerm", perm, "write", 0)
		self.addCleanup(frappe.db.set_value, "Custom DocPerm", perm, "write", 1)
		add_sales_manager_settings_permissions()
		self.assertEqual(frappe.db.get_value("Custom DocPerm", perm, "write"), 0)
