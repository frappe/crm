import frappe
from frappe.tests import IntegrationTestCase

from crm.install import add_insights_roles


class TestAddInsightsRoles(IntegrationTestCase):
	def setUp(self):
		for role in ("Insights Admin", "Insights User"):
			if not frappe.db.exists("Role", role):
				frappe.get_doc({"doctype": "Role", "role_name": role, "desk_access": 1}).insert()

	def test_user_with_a_deleted_role_still_gets_the_insights_role(self):
		user = frappe.get_doc(
			{
				"doctype": "User",
				"email": "stale-role@example.com",
				"first_name": "Stale",
				"send_welcome_email": 0,
				"roles": [{"role": "Sales User"}],
			}
		).insert()
		frappe.get_doc(
			{
				"doctype": "Has Role",
				"parent": user.name,
				"parenttype": "User",
				"parentfield": "roles",
				"role": "Role Of A Removed App",
			}
		).db_insert()

		add_insights_roles()

		roles = frappe.get_all("Has Role", filters={"parenttype": "User", "parent": user.name}, pluck="role")
		self.assertIn("Insights User", roles)
		self.assertIn("Sales User", roles)
