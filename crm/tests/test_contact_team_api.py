import json
from unittest.mock import patch

import frappe
from frappe.exceptions import FrappeTypeError
from frappe.tests import IntegrationTestCase

import crm.api
from crm.api import contact as contact_api
from crm.api import session as old_session
from crm.api import team as team_api
from crm.api import user as old_user
from crm.api.contact import ui as contact_ui
from crm.api.team import ui as team_ui
from crm.fcrm.doctype.crm_deal.test_crm_deal import create_test_contact, create_test_deal
from crm.tests.test_record_api import AgentApiRules, DeprecatedPathRules
from crm.tests.test_user_role_profile import make_user, user_roles


class TestContactApiRules(AgentApiRules, IntegrationTestCase):
	api_module = contact_api
	methods = frozenset({"get_linked_deals", "add_email_or_phone", "set_primary_email_or_phone"})
	# the path did not change, so released POST callers keep working until the next major
	reads_with_post = frozenset({"get_linked_deals"})


class TestContactUiRules(AgentApiRules, IntegrationTestCase):
	api_module = contact_ui
	methods = frozenset({"search_emails"})
	reads = frozenset({"search_emails"})


class TestTeamApiRules(AgentApiRules, IntegrationTestCase):
	api_module = team_api
	methods = frozenset(
		{
			"get_users",
			"add_existing_users",
			"update_user_role",
			"remove_crm_roles_from_user",
			"invite_by_email",
		}
	)
	reads = frozenset({"get_users"})


class TestTeamUiRules(AgentApiRules, IntegrationTestCase):
	api_module = team_ui
	methods = frozenset({"get_user_info"})
	reads_with_post = frozenset({"get_user_info"})


class TestContactDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = contact_api
	moved = frozenset({"create_new", "set_as_primary", "search_emails"})


class TestSessionDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = old_session
	moved = frozenset({"get_users", "get_user_info", "get_organizations"})


class TestUserDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = old_user
	moved = frozenset(
		{"add_existing_users", "update_user_role", "remove_crm_roles_from_user", "change_password"}
	)


class TestReleasedHelperPaths(IntegrationTestCase):
	"""Custom apps and patches import these from the old modules."""

	def test_moved_helpers_stay_importable(self):
		released = {
			old_session: ("CRM_ALLOWED_ROLES", "USER_FIELDS", "get_session_role_flags"),
			old_user: (
				"FLOW_ROLE",
				"add_flow_role_on_joining",
				"remove_roles",
				"update_module_in_user",
				"validate_no_role_profile",
				"validate_password_strength",
			),
			contact_api: ("validate", "update_deals_email_mobile_no", "add_deal_version"),
		}
		for module, names in released.items():
			for name in names:
				self.assertTrue(hasattr(module, name), f"{module.__name__}.{name}")


class TestContactEmailsAndPhones(IntegrationTestCase):
	def setUp(self):
		self.contact = create_test_contact(first_name="Contact API", email="first@contact-api.test")

	def reload(self):
		return frappe.get_doc("Contact", self.contact.name)

	def test_add_email_and_phone_and_make_them_primary(self):
		self.assertTrue(contact_api.add_email_or_phone(self.contact.name, "email", "second@contact-api.test"))
		self.assertTrue(contact_api.add_email_or_phone(self.contact.name, "mobile_no", "+911234567890"))
		contact = self.reload()
		self.assertEqual([row.is_primary for row in contact.email_ids], [1, 0])
		# the first number is the primary one
		self.assertEqual(contact.mobile_no, "+911234567890")

		contact_api.set_primary_email_or_phone(self.contact.name, "email", "second@contact-api.test")
		self.assertEqual(self.reload().email_id, "second@contact-api.test")

	def test_make_another_mobile_number_primary(self):
		contact_api.add_email_or_phone(self.contact.name, "mobile_no", "+911111111111")
		contact_api.add_email_or_phone(self.contact.name, "phone", "+912222222222")
		contact_api.set_primary_email_or_phone(self.contact.name, "mobile_no", "+912222222222")
		self.assertEqual(self.reload().mobile_no, "+912222222222")

	def test_rejects_an_unknown_field(self):
		with self.assertRaises(FrappeTypeError):
			contact_api.add_email_or_phone(self.contact.name, "fax", "123")

	def test_old_paths_still_work(self):
		self.assertTrue(contact_api.create_new(self.contact.name, "email", "old@contact-api.test"))
		self.assertTrue(contact_api.set_as_primary(self.contact.name, "email", "old@contact-api.test"))
		self.assertEqual(self.reload().email_id, "old@contact-api.test")

	def test_needs_write_access(self):
		get_or_make_user("contact-api-guest@example.com")
		frappe.set_user("contact-api-guest@example.com")
		self.addCleanup(frappe.set_user, "Administrator")
		with self.assertRaises(frappe.PermissionError):
			contact_api.add_email_or_phone(self.contact.name, "email", "no@contact-api.test")


class TestContactReads(IntegrationTestCase):
	def test_search_emails_returns_name_and_email_rows(self):
		contact = create_test_contact(first_name="Searchable", email="searchable@contact-api.test")
		rows = contact_ui.search_emails("searchable@contact-api")
		self.assertIn(["Searchable", "searchable@contact-api.test", contact.name], [list(r) for r in rows])
		self.assertEqual(contact_api.search_emails("searchable@contact-api"), rows)

	def test_linked_deals_are_bounded(self):
		contact = create_test_contact(first_name="Linked")
		for _ in range(2):
			deal = create_test_deal(organization="Contact API Org")
			deal.append("contacts", {"contact": contact.name})
			deal.save(ignore_permissions=True)
		self.assertEqual(len(contact_api.get_linked_deals(contact.name)), 2)
		self.assertEqual(len(contact_api.get_linked_deals(contact.name, limit=1)), 1)


class TestTeamUsers(IntegrationTestCase):
	def test_get_users_keeps_its_shape(self):
		all_users, crm_users = team_api.get_users()
		self.assertEqual(all_users, crm_users)
		admin = next(user for user in crm_users if user.name == "Administrator")
		self.assertEqual(admin.role, "System Manager")
		for key in ("email", "full_name", "roles", "is_telephony_agent", "language"):
			self.assertIn(key, admin)
		self.assertEqual(old_session.get_users(), (all_users, crm_users))

	def test_include_all_adds_users_without_a_crm_role(self):
		outsider = get_or_make_user("team-api-outsider@example.com")
		all_users, crm_users = team_api.get_users(include_all=True)
		self.assertIn(outsider.name, {user.name for user in all_users})
		self.assertNotIn(outsider.name, {user.name for user in crm_users})

	def test_include_all_needs_a_manager(self):
		outsider = get_or_make_user("team-api-outsider@example.com")
		manager = get_or_make_user("team-api-manager@example.com")
		manager.add_roles("Sales Manager")
		agent = get_or_make_user("team-api-agent@example.com")
		agent.add_roles("Sales User")
		self.addCleanup(frappe.set_user, "Administrator")
		frappe.set_user(manager.name)
		self.assertIn(outsider.name, {user.name for user in team_api.get_users(include_all=True)[0]})
		frappe.set_user(agent.name)
		all_users, crm_users = team_api.get_users(include_all=True)
		self.assertEqual(all_users, crm_users)
		self.assertNotIn(outsider.name, {user.name for user in all_users})

	def test_get_user_info_takes_a_list_and_the_old_path_json_text(self):
		info = team_ui.get_user_info(["Administrator"])
		self.assertEqual(info[0].name, "Administrator")
		self.assertEqual(old_session.get_user_info(json.dumps(["Administrator"])), info)
		self.assertEqual(team_ui.get_user_info([]), [])

	def test_get_user_info_finds_a_user_by_email(self):
		from frappe.core.doctype.user.test_user import test_user

		with test_user(roles=["Sales User"], generated_id=True) as user:
			info = team_ui.get_user_info([user.email])

		self.assertEqual([row.name for row in info], [user.name])


class TestTeamRoles(IntegrationTestCase):
	def setUp(self):
		self.user = get_or_make_user("team-api-member@example.com")

	def test_add_change_and_remove_a_crm_user(self):
		team_api.add_existing_users([self.user.name], "Sales User")
		self.assertIn("Sales User", user_roles(self.user.name))

		team_api.update_user_role(self.user.name, "Sales Manager")
		self.assertTrue({"Sales User", "Sales Manager"} <= user_roles(self.user.name))

		team_api.remove_crm_roles_from_user(self.user.name)
		self.assertFalse({"Sales User", "Sales Manager"} & user_roles(self.user.name))

	def test_old_add_existing_users_takes_json_text(self):
		old_user.add_existing_users(json.dumps([self.user.name]), "Sales User")
		self.assertIn("Sales User", user_roles(self.user.name))

	def test_only_a_system_manager_gives_sales_manager(self):
		team_api.add_existing_users([self.user.name], "Sales User")
		manager = get_or_make_user("team-api-manager@example.com")
		manager.add_roles("Sales Manager")
		frappe.set_user(manager.name)
		self.addCleanup(frappe.set_user, "Administrator")
		with self.assertRaises(frappe.PermissionError):
			team_api.add_existing_users([self.user.name], "Sales Manager")

	def test_a_sales_manager_cannot_change_a_system_manager(self):
		admin_user = get_or_make_user("team-api-system-manager@example.com")
		admin_user.add_roles("System Manager", "Sales User")
		manager = get_or_make_user("team-api-manager@example.com")
		manager.add_roles("Sales Manager")
		frappe.set_user(manager.name)
		self.addCleanup(frappe.set_user, "Administrator")
		with self.assertRaises(frappe.PermissionError):
			team_api.update_user_role(admin_user.name, "Sales User")
		with self.assertRaises(frappe.PermissionError):
			team_api.remove_crm_roles_from_user(admin_user.name)
		self.assertIn("System Manager", user_roles(admin_user.name))


class TestOldWritePathsArePostOnly(IntegrationTestCase):
	def test_old_write_paths_refuse_get(self):
		old_writes = (
			contact_api.create_new,
			contact_api.set_as_primary,
			old_user.add_existing_users,
			old_user.update_user_role,
			old_user.remove_crm_roles_from_user,
			crm.api.invite_by_email,
		)
		for fn in old_writes:
			self.assertEqual(
				list(frappe.allowed_http_methods_for_whitelisted_func[fn]), ["POST"], fn.__name__
			)


class TestInviteByEmail(IntegrationTestCase):
	def test_invites_new_emails_once(self):
		member = get_or_make_user("team-api-invited-member@example.com").email
		with patch("frappe.sendmail"):
			result = team_api.invite_by_email(f"invite-a@team-api.test, {member}", "Sales User")
		self.assertEqual(
			(result["existing_members"], result["to_invite"]), ([member], ["invite-a@team-api.test"])
		)
		self.assertTrue(frappe.db.exists("CRM Invitation", {"email": "invite-a@team-api.test"}))

		with patch("frappe.sendmail"):
			again = crm.api.invite_by_email("invite-a@team-api.test", "Sales User")
		self.assertEqual((again["existing_invites"], again["to_invite"]), (["invite-a@team-api.test"], []))

	def test_no_valid_email_returns_none(self):
		self.assertIsNone(team_api.invite_by_email("", "Sales User"))


def get_or_make_user(email):
	if name := frappe.db.get_value("User", {"email": email}):
		return frappe.get_doc("User", name)
	return make_user(email)
