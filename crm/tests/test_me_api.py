import frappe
from frappe.auth import LoginAttemptTracker
from frappe.sessions import hash_sid
from frappe.tests import IntegrationTestCase
from frappe.utils.password import check_password, update_password

from crm.api import home, me, notifications, session, team, user
from crm.api.me import ui as me_ui
from crm.tests.test_home import make_user
from crm.tests.test_record_api import AgentApiRules, DeprecatedPathRules

ME_USER = "me.agent@example.com"
OUTSIDER = "me.outsider@example.com"
OLD_PASSWORD = "Old#Pass-2026-crm"
NEW_PASSWORD = "New#Pass-2026-crm"


class TestMeApiRules(AgentApiRules, IntegrationTestCase):
	api_module = me
	methods = frozenset(
		{"set_landing_page", "set_morning_digest", "get_notifications", "get_unread_count", "mark_as_read"}
	)
	reads = frozenset({"get_notifications", "get_unread_count"})


class TestMeUiRules(AgentApiRules, IntegrationTestCase):
	api_module = me_ui
	methods = frozenset({"change_password"})


class TestNotificationsDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = notifications
	moved = frozenset({"get_notifications", "get_unread_count", "mark_as_read"})


class TestOldPaths(IntegrationTestCase):
	def tearDown(self):
		frappe.set_user("Administrator")

	def test_old_read_paths_take_get_and_post(self):
		for fn in (notifications.get_notifications, notifications.get_unread_count):
			methods = frappe.allowed_http_methods_for_whitelisted_func[fn]
			self.assertEqual(set(methods), {"GET", "POST", "QUERY"}, fn.__name__)

	def test_old_write_paths_take_post_only(self):
		for fn in (
			notifications.mark_as_read,
			home.set_landing_page,
			home.set_morning_digest,
			user.change_password,
		):
			self.assertEqual(frappe.allowed_http_methods_for_whitelisted_func[fn], ("POST",), fn.__name__)

	def test_old_landing_page_path_still_works(self):
		frappe.set_user(make_user(ME_USER, "Sales User"))
		home.set_landing_page("Deals")
		self.assertEqual(frappe.defaults.get_user_default(me.LANDING_PAGE_KEY), "Deals")
		home.set_landing_page("Home")

	def test_released_helpers_stay_importable(self):
		self.assertIs(session.get_session_role_flags, me.get_session_role_flags)
		self.assertIs(home.LANDING_PAGE_KEY, me.LANDING_PAGE_KEY)
		self.assertEqual(notifications.NOTIFICATIONS_PAGE_LENGTH, 50)
		self.assertTrue(callable(notifications.get_hash))

	def test_team_uses_the_role_flags_from_me(self):
		self.assertIs(team.get_session_role_flags, me.get_session_role_flags)


class TestSessionRoleFlags(IntegrationTestCase):
	def tearDown(self):
		frappe.set_user("Administrator")

	def test_flags_name_the_highest_crm_role(self):
		frappe.set_user(make_user(ME_USER, "Sales User"))
		self.assertEqual(
			me.get_session_role_flags(),
			{"is_system_manager": False, "is_sales_manager": False, "is_sales_user": True},
		)

	def test_a_user_without_a_crm_role_is_refused(self):
		frappe.set_user(make_user(OUTSIDER))
		with self.assertRaises(frappe.PermissionError):
			me.get_session_role_flags()


class TestChangePassword(IntegrationTestCase):
	def setUp(self):
		make_user(ME_USER, "Sales User")
		update_password(ME_USER, OLD_PASSWORD)
		self.tracker = LoginAttemptTracker(ME_USER)
		self.tracker.add_success_attempt()
		frappe.set_user(ME_USER)

	def tearDown(self):
		self.tracker.add_success_attempt()
		frappe.set_user("Administrator")

	def test_changes_the_password(self):
		me_ui.change_password(OLD_PASSWORD, NEW_PASSWORD)
		self.assertEqual(check_password(ME_USER, NEW_PASSWORD), ME_USER)

	def test_old_path_changes_the_password(self):
		user.change_password(OLD_PASSWORD, NEW_PASSWORD)
		self.assertEqual(check_password(ME_USER, NEW_PASSWORD), ME_USER)

	def test_refuses_the_same_password(self):
		with self.assertRaises(frappe.ValidationError):
			me_ui.change_password(OLD_PASSWORD, OLD_PASSWORD)

	def test_a_wrong_password_counts_as_a_failed_login(self):
		with self.assertRaises(frappe.ValidationError):
			me_ui.change_password("wrong-password", NEW_PASSWORD)
		self.assertEqual(self.tracker.login_failed_count, 1)

	def test_locks_out_after_too_many_failures(self):
		for _ in range(self.tracker.max_failed_logins + 1):
			with self.assertRaises(frappe.ValidationError):
				me_ui.change_password("wrong-password", NEW_PASSWORD)
		with self.assertRaisesRegex(frappe.ValidationError, "Too many failed attempts"):
			me_ui.change_password(OLD_PASSWORD, NEW_PASSWORD)
		self.assertEqual(check_password(ME_USER, OLD_PASSWORD), ME_USER)

	def set_logout_on_password_reset(self, value: int):
		# only this field: saving the whole System Settings needs language and time zone set
		previous = frappe.db.get_single_value("System Settings", "logout_on_password_reset")
		self.addCleanup(set_system_setting, "logout_on_password_reset", previous)
		set_system_setting("logout_on_password_reset", value)

	def test_ends_other_sessions_when_system_settings_ask(self):
		current, other = add_session(frappe.session.sid), add_session("other-device-sid")

		self.set_logout_on_password_reset(1)
		me_ui.change_password(OLD_PASSWORD, NEW_PASSWORD)

		self.assertEqual(get_session_ids(), {current})
		self.assertNotIn(other, get_session_ids())

	def test_keeps_other_sessions_when_system_settings_do_not_ask(self):
		sessions = {add_session(frappe.session.sid), add_session("other-device-sid")}

		self.set_logout_on_password_reset(0)
		me_ui.change_password(OLD_PASSWORD, NEW_PASSWORD)

		self.assertEqual(get_session_ids(), sessions)


def set_system_setting(fieldname: str, value):
	frappe.db.set_single_value("System Settings", fieldname, value)
	# get_system_settings reads the in-process client cache, which redis clears a moment later
	frappe.client_cache.delete_value(frappe.get_document_cache_key("System Settings", "System Settings"))


def add_session(sid: str) -> str:
	sid_hash = hash_sid(sid)
	sessions = frappe.qb.DocType("Sessions")
	frappe.qb.into(sessions).columns(
		sessions.sessiondata, sessions.user, sessions.lastupdate, sessions.sid, sessions.status
	).insert("{}", ME_USER, frappe.utils.now(), sid_hash, "Active").run()
	return sid_hash


def get_session_ids() -> set[str]:
	sessions = frappe.qb.DocType("Sessions")
	return set(frappe.qb.from_(sessions).select(sessions.sid).where(sessions.user == ME_USER).run(pluck=True))
