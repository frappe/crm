import frappe
from frappe.tests import IntegrationTestCase

from crm.api import doctype_page
from crm.api.doctype_page.settings import DOCTYPE_ONLY_KEYS, SETTINGS_KEYS
from crm.tests.test_form_layout_api import make_user
from crm.tests.test_record_api import AgentApiRules

CUSTOM_DOCTYPE = "DocType Page Test Thing"
PAYLOAD_KEYS = {
	"doctype",
	"label",
	"module",
	"app",
	"app_title",
	"standing",
	"kind",
	"developer_mode",
	"mode",
	"modes",
	"can_change_fields",
	"can_change_settings",
	"opens_in_dialog",
	"settings",
	"locked",
	"changed",
}
# Customize adds the rows only Design changes; Export's counts come with developer mode
CUSTOMIZE_KEYS = {"design_only"}


class TestDoctypePageApiRules(AgentApiRules, IntegrationTestCase):
	api_module = doctype_page
	methods = frozenset(
		{
			"get_doctype_page",
			"save_doctype_settings",
			"reset_doctype_setting",
			"export_doctype_customizations",
		}
	)
	reads = frozenset({"get_doctype_page"})


class TestStandardDoctypePage(IntegrationTestCase):
	def tearDown(self):
		# a refused save leaves its Property Setter until the rollback, and the meta read since in the cache
		frappe.db.rollback()
		frappe.clear_cache(doctype="CRM Deal")

	def test_payload(self):
		page = doctype_page.get_doctype_page("CRM Deal")
		export = {"export"} if frappe.conf.developer_mode else set()
		self.assertEqual(set(page), PAYLOAD_KEYS | CUSTOMIZE_KEYS | export)
		self.assertEqual(page["mode"], "Customize")
		self.assertEqual(
			(page["label"], page["module"], page["app"], page["app_title"]),
			("Deal", "FCRM", "crm", "Frappe CRM"),
		)
		self.assertEqual((page["standing"], page["kind"]), ("standard", "regular"))
		self.assertTrue(page["can_change_fields"] and page["can_change_settings"])
		self.assertFalse(page["opens_in_dialog"])
		self.assertEqual(tuple(page["settings"]), SETTINGS_KEYS)
		self.assertEqual(page["settings"]["title_field"], "organization")
		self.assertIsInstance(page["settings"]["track_changes"], int)
		self.assertEqual(set(page["locked"]), set(DOCTYPE_ONLY_KEYS))

	def test_dialog_doctype_and_kind(self):
		self.assertTrue(doctype_page.get_doctype_page("CRM Task")["opens_in_dialog"])
		products = doctype_page.get_doctype_page("CRM Products")
		self.assertEqual(products["kind"], "child")
		# CRM's table field reads it, so the page offers it
		self.assertIn("editable_grid", products["settings"])

	def test_save_and_reset_round_trip(self):
		value = 1 - doctype_page.get_doctype_page("CRM Deal")["settings"]["allow_copy"]
		page = doctype_page.save_doctype_settings("CRM Deal", {"allow_copy": value})
		self.assertEqual(page["settings"]["allow_copy"], value)
		self.assertIn("allow_copy", page["changed"])
		self.assertEqual(frappe.get_meta("CRM Deal").allow_copy, value)

		page = doctype_page.reset_doctype_setting("CRM Deal", "allow_copy")
		self.assertEqual(page["settings"]["allow_copy"], 1 - value)
		self.assertNotIn("allow_copy", page["changed"])

	def test_only_changed_settings_are_written(self):
		settings = doctype_page.get_doctype_page("CRM Deal")["settings"]
		unchanged = {key: value for key, value in settings.items() if key not in DOCTYPE_ONLY_KEYS}
		before = frappe.db.count("Property Setter", {"doc_type": "CRM Deal"})
		doctype_page.save_doctype_settings("CRM Deal", unchanged)
		self.assertEqual(frappe.db.count("Property Setter", {"doc_type": "CRM Deal"}), before)

	def test_refuses_unknown_and_locked_settings(self):
		with self.assertRaisesRegex(frappe.ValidationError, "hide_toolbar"):
			doctype_page.save_doctype_settings("CRM Deal", {"hide_toolbar": 1})
		with self.assertRaisesRegex(frappe.PermissionError, "allow_rename"):
			doctype_page.save_doctype_settings("CRM Deal", {"allow_rename": 0})
		with self.assertRaisesRegex(frappe.PermissionError, "track_seen"):
			doctype_page.reset_doctype_setting("CRM Deal", "track_seen")

	def test_customize_form_checks_run(self):
		with self.assertRaises(frappe.ValidationError):
			doctype_page.save_doctype_settings("CRM Deal", {"title_field": "no_such_field"})

	def test_unknown_doctype(self):
		with self.assertRaises(frappe.DoesNotExistError):
			doctype_page.get_doctype_page("No Such DocType")

	def test_system_manager_only(self):
		with self.set_user(make_user("doctype-page-manager@example.com", "Sales Manager")):
			with self.assertRaises(frappe.PermissionError):
				doctype_page.get_doctype_page("CRM Deal")
			with self.assertRaises(frappe.PermissionError):
				doctype_page.save_doctype_settings("CRM Deal", {"allow_copy": 1})


class TestCoreDoctypePage(IntegrationTestCase):
	def test_payload_locks_everything(self):
		page = doctype_page.get_doctype_page("User")
		self.assertEqual((page["standing"], page["app"]), ("core", "frappe"))
		self.assertFalse(page["can_change_fields"] or page["can_change_settings"])
		self.assertEqual(set(page["locked"]), set(SETTINGS_KEYS))
		self.assertEqual(page["changed"], [])

	def test_save_and_reset_refused(self):
		with self.assertRaisesRegex(frappe.PermissionError, "Core DocTypes"):
			doctype_page.save_doctype_settings("User", {"allow_copy": 1})
		with self.assertRaisesRegex(frappe.PermissionError, "Core DocTypes"):
			doctype_page.reset_doctype_setting("User", "allow_copy")


class TestCustomDoctypePage(IntegrationTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		make_custom_doctype()

	@classmethod
	def tearDownClass(cls):
		drop_custom_doctype()
		super().tearDownClass()

	def test_payload(self):
		page = doctype_page.get_doctype_page(CUSTOM_DOCTYPE)
		self.assertEqual(page["mode"], "Design")
		self.assertEqual((page["standing"], page["kind"], page["module"]), ("custom", "regular", "FCRM"))
		self.assertTrue(page["can_change_fields"] and page["can_change_settings"])
		self.assertEqual((page["locked"], page["changed"]), ({}, []))

	def test_save_changes_the_doctype(self):
		page = doctype_page.save_doctype_settings(
			CUSTOM_DOCTYPE, {"description": "Things to test", "allow_rename": 0, "title_field": "title"}
		)
		self.assertEqual(
			{key: page["settings"][key] for key in ("description", "allow_rename", "title_field")},
			{"description": "Things to test", "allow_rename": 0, "title_field": "title"},
		)
		self.assertEqual(frappe.db.get_value("DocType", CUSTOM_DOCTYPE, "title_field"), "title")
		self.assertFalse(frappe.db.exists("Property Setter", {"doc_type": CUSTOM_DOCTYPE}))

	def test_reset_refused(self):
		with self.assertRaises(frappe.ValidationError):
			doctype_page.reset_doctype_setting(CUSTOM_DOCTYPE, "allow_copy")


def make_custom_doctype():
	drop_custom_doctype()
	frappe.get_doc(
		{
			"doctype": "DocType",
			"name": CUSTOM_DOCTYPE,
			"module": "FCRM",
			"custom": 1,
			"autoname": "hash",
			"fields": [
				{"fieldname": "title", "label": "Title", "fieldtype": "Data"},
				{"fieldname": "notes", "label": "Notes", "fieldtype": "Small Text"},
			],
			"permissions": [{"role": "System Manager", "read": 1, "write": 1, "create": 1, "delete": 1}],
		}
	).insert()
	frappe.db.commit()  # DocType changes are DDL and commit anyway  # nosemgrep


def drop_custom_doctype():
	frappe.db.rollback()
	frappe.set_user("Administrator")
	if frappe.db.exists("DocType", CUSTOM_DOCTYPE):
		frappe.delete_doc("DocType", CUSTOM_DOCTYPE, force=True)
	# Frappe keeps a deleted doctype's table
	frappe.db.sql_ddl(f"drop table if exists `tab{CUSTOM_DOCTYPE}`")  # nosemgrep
	frappe.db.commit()  # DocType changes are DDL and commit anyway  # nosemgrep
