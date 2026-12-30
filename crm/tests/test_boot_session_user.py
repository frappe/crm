import json

import frappe
from frappe.tests import IntegrationTestCase

from crm.api.team import get_users
from crm.tests.test_home import make_user
from crm.www.crm import get_boot

AGENT = "boot.agent@example.com"
OUTSIDER = "boot.outsider@example.com"


class TestBootSessionUser(IntegrationTestCase):
	def setUp(self):
		make_user(AGENT, "Sales User")
		make_user(OUTSIDER, "Blogger" if frappe.db.exists("Role", "Blogger") else "Desk User")

	def tearDown(self):
		frappe.set_user("Administrator")

	def get_boot_user(self, user):
		frappe.set_user(user)
		return get_boot()["crm_session_user"]

	def test_matches_the_user_in_the_users_list(self):
		boot_user = self.get_boot_user(AGENT)
		listed = next(user for user in get_users()[1] if user.name == AGENT)
		self.assertEqual(frappe.parse_json(frappe.as_json(listed)), boot_user)
		self.assertEqual(boot_user["role"], "Sales User")

	def test_is_plain_json(self):
		frappe.db.set_value("User", AGENT, "crm_availability_changed_on", frappe.utils.now_datetime())
		json.dumps(self.get_boot_user(AGENT))

	def test_administrator_is_a_system_manager(self):
		self.assertEqual(self.get_boot_user("Administrator")["role"], "System Manager")

	def test_empty_without_a_crm_role(self):
		self.assertEqual(self.get_boot_user(OUTSIDER), {})
		self.assertEqual(self.get_boot_user("Guest"), {})
