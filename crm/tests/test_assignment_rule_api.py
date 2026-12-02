import frappe
from frappe.tests import IntegrationTestCase

from crm.api.assignment_rule import duplicate_assignment_rule, get_assignment_rules_list

SALES_USER = "assignment.rule.agent@example.com"
RULE = "Test CRM Assignment Rule"


class TestAssignmentRuleAPI(IntegrationTestCase):
	def setUp(self):
		if not frappe.db.exists("User", SALES_USER):
			frappe.get_doc(
				{"doctype": "User", "email": SALES_USER, "first_name": "Agent", "send_welcome_email": 0}
			).insert(ignore_permissions=True)
		frappe.get_doc("User", SALES_USER).add_roles("Sales User")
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
