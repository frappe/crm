import frappe
from frappe.tests import IntegrationTestCase

from crm.api import assignment_rule as old_assignment_rule
from crm.api import form as old_form
from crm.api import settings as settings_api
from crm.api import trial_feedback as old_trial_feedback
from crm.api.settings import ui as settings_ui
from crm.demo import api as old_demo_api
from crm.install import SALES_MANAGER_SETTINGS_DOCTYPES, add_sales_manager_settings_permissions
from crm.tests.test_record_api import AgentApiRules, DeprecatedPathRules
from crm.tests.test_user_role_profile import make_user

SALES_USER = "settings-api-sales@example.com"
SALES_MANAGER = "settings-api-manager@example.com"
NO_CRM_ROLE_USER = "settings-api-no-role@example.com"
RULE = "Settings API Rule"


class TestSettingsApiRules(AgentApiRules, IntegrationTestCase):
	api_module = settings_api
	methods = frozenset(
		{
			"create_email_account",
			"get_assignment_rules_list",
			"duplicate_assignment_rule",
			"save_holiday_list",
			"discard_demo_data",
			"list_forms",
			"get_form_config",
			"save_form",
			"set_published",
			"delete_form",
			"list_booking_pages",
			"create_booking_page",
			"get_system_defaults",
			"save_system_defaults",
		}
	)
	reads = frozenset(
		{
			"get_assignment_rules_list",
			"list_forms",
			"get_form_config",
			"list_booking_pages",
			"get_system_defaults",
		}
	)

	def test_reads_are_read_only(self):
		for name in self.reads:
			self.assertTrue(getattr(getattr(settings_api, name), "read_only", False), name)


class TestSettingsUiRules(AgentApiRules, IntegrationTestCase):
	api_module = settings_ui
	methods = frozenset(
		{
			"permitted_doctype_query",
			"clear_demo_data",
			"get_form_fields",
			"get_hidden_seed",
			"link_field_guest_access",
			"grant_guest_link_access",
			"hosts_without_google",
			"google_status",
			"submit_trial_feedback",
		}
	)
	reads = frozenset({"get_form_fields", "get_hidden_seed", "link_field_guest_access"})
	# a Link query takes a filters dict, and the Google checks take a list of hosts
	reads_with_post = frozenset({"permitted_doctype_query", "hosts_without_google", "google_status"})


class TestFormDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = old_form
	moved = frozenset(
		{
			"get_form_fields",
			"get_hidden_seed",
			"link_field_guest_access",
			"grant_guest_link_access",
			"list_forms",
			"get_form_config",
			"save_form",
			"set_published",
			"delete_form",
		}
	)


class TestAssignmentRuleDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = old_assignment_rule
	moved = frozenset({"get_assignment_rules_list", "duplicate_assignment_rule"})


class TestDemoDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = old_demo_api
	moved = frozenset({"discard_demo_data", "clear_demo_data"})


class TestTrialFeedbackDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = old_trial_feedback
	moved = frozenset({"submit_trial_feedback"})


class TestReleasedHelperPaths(IntegrationTestCase):
	"""Custom apps and queued jobs name these on the old modules."""

	def test_moved_helpers_stay_importable(self):
		released = {
			old_form: (
				"ALLOWED_DOCTYPES",
				"enrich_form_submission",
				"ensure_form_source",
				"guest_can_select",
			),
			old_demo_api: ("create_demo_data", "create_demo_data_in_background", "queue_demo_data"),
			settings_api: ("email_service_config",),
		}
		for module, names in released.items():
			for name in names:
				self.assertTrue(hasattr(module, name), f"{module.__name__}.{name}")

	def test_test_submit_form_stays_on_its_path(self):
		self.assertIn(old_form.test_submit_form, frappe.whitelisted)
		self.assertFalse(hasattr(old_form.test_submit_form, "replaced_by"))


class TestAssignmentRules(IntegrationTestCase):
	def setUp(self):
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

	def test_list_keys_and_types(self):
		row = next(r for r in settings_api.get_assignment_rules_list() if r["name"] == RULE)
		self.assertEqual(set(row), {"name", "description", "disabled", "priority", "users_exists"})
		self.assertIs(row["users_exists"], True)

	def test_list_queries_do_not_grow_with_the_rules(self):
		settings_api.get_assignment_rules_list()  # warm the meta cache
		for index in range(3):
			settings_api.duplicate_assignment_rule(RULE, f"{RULE} {index}")
		with self.assertQueryCount(2, query_type=("select",)):
			settings_api.get_assignment_rules_list()

	def test_duplicate_returns_the_new_rule(self):
		copy = settings_api.duplicate_assignment_rule(RULE, f"{RULE} copy")
		self.assertEqual(copy["name"], f"{RULE} copy")
		self.assertEqual(copy["document_type"], "CRM Lead")
		self.assertEqual(
			old_assignment_rule.duplicate_assignment_rule(RULE, f"{RULE} old")["name"], f"{RULE} old"
		)


class TestEmailAccount(IntegrationTestCase):
	def test_unknown_service_throws(self):
		with self.assertRaises(frappe.ValidationError):
			settings_api.create_email_account({"service": "Carrier Pigeon", "email_id": "a@example.com"})


class TestSalesManagerSettings(IntegrationTestCase):
	def setUp(self):
		for email, role in ((SALES_USER, "Sales User"), (SALES_MANAGER, "Sales Manager")):
			if not frappe.db.exists("User", email):
				make_user(email).add_roles(role)
		self.addCleanup(frappe.set_user, "Administrator")

	def test_manager_has_full_access_to_the_settings_doctypes(self):
		add_sales_manager_settings_permissions()
		for doctype in SALES_MANAGER_SETTINGS_DOCTYPES:
			for ptype in ("read", "write", "create", "delete"):
				self.assertTrue(frappe.has_permission(doctype, ptype, user=SALES_MANAGER), (doctype, ptype))

	def test_manager_reads_and_saves_the_system_defaults(self):
		frappe.set_user(SALES_MANAGER)
		defaults = settings_api.get_system_defaults()
		self.assertEqual(
			set(defaults),
			{
				"currency",
				"currency_precision",
				"number_format",
				"float_precision",
				"date_format",
				"time_format",
			},
		)
		saved = settings_api.save_system_defaults({"date_format": "dd/mm/yyyy"})
		self.assertEqual(saved, {**defaults, "date_format": "dd/mm/yyyy"})

	def test_saving_the_defaults_ignores_other_system_settings(self):
		before = frappe.db.get_single_value("System Settings", "session_expiry")
		frappe.set_user(SALES_MANAGER)
		settings_api.save_system_defaults({"session_expiry": "01:23"})
		self.assertEqual(frappe.db.get_single_value("System Settings", "session_expiry"), before)

	def test_system_defaults_need_a_manager(self):
		frappe.set_user(SALES_USER)
		with self.assertRaises(frappe.PermissionError):
			settings_api.get_system_defaults()
		with self.assertRaises(frappe.PermissionError):
			settings_api.save_system_defaults({"date_format": "dd/mm/yyyy"})


class TestManagerChecks(IntegrationTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		if not frappe.db.exists("User", SALES_USER):
			make_user(SALES_USER).add_roles("Sales User")

	def setUp(self):
		frappe.set_user(SALES_USER)
		self.addCleanup(frappe.set_user, "Administrator")

	def test_form_builder_lookups_need_a_manager_or_a_booking_page_editor(self):
		# a Sales User edits their own booking page's form
		self.assertTrue(settings_ui.get_form_fields("CRM Lead"))
		if not frappe.db.exists("User", NO_CRM_ROLE_USER):
			make_user(NO_CRM_ROLE_USER)
		frappe.set_user(NO_CRM_ROLE_USER)
		with self.assertRaises(frappe.PermissionError):
			settings_ui.get_form_fields("CRM Lead")
		with self.assertRaises(frappe.PermissionError):
			settings_ui.get_hidden_seed("CRM Lead")

	def test_restore_buttons_need_a_system_manager(self):
		settings = frappe.get_single("FCRM Settings")
		with self.assertRaises(frappe.PermissionError):
			settings.restore_defaults()
		with self.assertRaises(frappe.PermissionError):
			settings.restore_demo_data()

	def test_restore_buttons_take_post_only(self):
		from crm.fcrm.doctype.fcrm_settings.fcrm_settings import FCRMSettings

		for fn in (FCRMSettings.restore_defaults, FCRMSettings.restore_demo_data):
			self.assertEqual(frappe.allowed_http_methods_for_whitelisted_func[fn], ("POST",), fn.__name__)

	def test_demo_data_needs_a_manager(self):
		with self.assertRaises(frappe.PermissionError):
			settings_ui.clear_demo_data()
		with self.assertRaises(frappe.PermissionError):
			settings_api.discard_demo_data()


class TestForms(IntegrationTestCase):
	def test_hidden_seed_has_status_with_a_default(self):
		hidden = {row["fieldname"]: row for row in settings_ui.get_hidden_seed("CRM Lead")}
		self.assertTrue(hidden["status"]["default"])

	def test_old_save_form_path_takes_json_text(self):
		form = '{"title": "Old path form", "route": "old-path-form", "document_type": "CRM Lead"}'
		saved = old_form.save_form(None, form)
		self.assertEqual(settings_api.get_form_config(saved["name"])["route"], "old-path-form")
		old_form.set_published(saved["name"], 1)
		self.assertTrue(settings_api.get_form_config(saved["name"])["published"])

	def test_list_forms_keys(self):
		saved = settings_api.save_form(
			None, {"title": "Keys form", "route": "keys-form", "document_type": "CRM Lead"}
		)
		row = next(r for r in settings_api.list_forms() if r.name == saved["name"])
		self.assertEqual(set(row), {"name", "title", "route", "document_type", "published", "modified"})


class TestBookingPages(IntegrationTestCase):
	def test_create_and_list(self):
		name = settings_api.create_booking_page("Settings API page", "settings-api-page")
		row = next(p for p in settings_api.list_booking_pages() if p.name == name)
		self.assertEqual(row.hosts, ["Administrator"])
		self.assertEqual(row.bookings, 0)
		self.assertFalse(row.enabled)
