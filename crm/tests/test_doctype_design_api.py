import os
import shutil
from contextlib import contextmanager

import frappe
from frappe.tests import IntegrationTestCase

from crm.api import customize, doctype_page
from crm.api.doctype_page.design import DESK_ONLY_KEYS
from crm.api.doctype_page.settings import DOCTYPE_ONLY_KEYS
from crm.form_layout.app_layout import get_app_layout, get_layouts_path
from crm.form_layout.site_layout import get_site_layout, set_site_layout
from crm.tests.test_doctype_page_api import CUSTOM_DOCTYPE, drop_custom_doctype, make_custom_doctype
from crm.tests.test_form_layout_api import make_user

# a test_ folder, which coverage leaves out: the cleanup removes the code its saves write
STANDARD_DOCTYPE = "Test CRM Design Thing"
SITE_FIELD = "custom_site_only"
SECTION = {"name": "main_section", "label": "", "columns": [{"name": "main_column", "fields": ["title"]}]}


@contextmanager
def developer_mode(on: bool):
	before = frappe.conf.developer_mode
	frappe.conf.developer_mode = int(on)
	try:
		yield
	finally:
		frappe.conf.developer_mode = before


def get_modes(page: dict) -> dict:
	return {mode["mode"]: mode["refusal"] for mode in page["modes"]}


class TestModes(IntegrationTestCase):
	def test_standard_doctype_follows_developer_mode(self):
		with developer_mode(True):
			page = doctype_page.get_doctype_page("CRM Deal")
			self.assertEqual(page["mode"], "Customize")
			self.assertEqual(get_modes(page), {"Customize": None, "Design": None})
			self.assertEqual([mode["mode"] for mode in page["modes"]], ["Customize", "Design"])
			self.assertEqual(doctype_page.get_doctype_page("CRM Deal", "Design")["mode"], "Design")
		with developer_mode(False):
			page = doctype_page.get_doctype_page("CRM Deal")
			self.assertIn("developer mode", get_modes(page)["Design"])
			with self.assertRaisesRegex(frappe.PermissionError, "developer mode"):
				doctype_page.get_doctype_page("CRM Deal", "Design")

	def test_core_doctype_opens_in_customize_only(self):
		page = doctype_page.get_doctype_page("User")
		self.assertEqual(page["mode"], "Customize")
		self.assertIn("core", get_modes(page)["Design"])
		with self.assertRaises(frappe.PermissionError):
			doctype_page.get_doctype_page("User", "Design")

	def test_standard_single_is_read_only_without_developer_mode(self):
		with developer_mode(False):
			page = doctype_page.get_doctype_page("FCRM Settings")
			self.assertEqual(page["mode"], "Design")
			self.assertTrue(all(get_modes(page).values()))
			self.assertFalse(page["can_change_settings"] or page["can_change_fields"])
			self.assertEqual(set(page["locked"]), set(page["settings"]))
			with self.assertRaisesRegex(frappe.PermissionError, "developer mode"):
				doctype_page.save_doctype_settings("FCRM Settings", {"track_changes": 1})
		with developer_mode(True):
			page = doctype_page.get_doctype_page("FCRM Settings")
			self.assertEqual((page["mode"], page["locked"]), ("Design", {}))

	def test_design_needs_system_manager(self):
		with self.set_user(make_user("doctype-design-manager@example.com", "Sales Manager")):
			with self.assertRaises(frappe.PermissionError):
				customize.rename_field("CRM Deal", "next_step", "follow_up")


class TestCustomDoctypeModes(IntegrationTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		make_custom_doctype()
		cls.addClassCleanup(drop_custom_doctype)

	def test_custom_doctype_opens_in_design(self):
		with developer_mode(False):
			page = doctype_page.get_doctype_page(CUSTOM_DOCTYPE)
			self.assertEqual((page["mode"], get_modes(page)["Design"]), ("Design", None))
			self.assertIn("custom DocType", get_modes(page)["Customize"])
			with self.assertRaises(frappe.PermissionError):
				doctype_page.get_doctype_page(CUSTOM_DOCTYPE, "Customize")

	def test_design_saves_lists_and_desk_only_settings_on_the_doctype(self):
		with developer_mode(False):
			states = [{"title": "Open", "color": "Blue"}, {"title": "Done", "color": "Green"}]
			page = doctype_page.save_doctype_settings(CUSTOM_DOCTYPE, {"states": states, "hide_toolbar": 1})
		self.assertEqual(page["lists"]["states"], states)
		self.assertEqual(page["settings"]["hide_toolbar"], 1)
		self.assertEqual(frappe.db.get_value("DocType", CUSTOM_DOCTYPE, "hide_toolbar"), 1)

	def test_layout_stays_the_sites_and_resets(self):
		with developer_mode(False):
			customize.save_form_layout(CUSTOM_DOCTYPE, "Details", sections=[SECTION], mode="Design")
			layout = customize.get_form_layout(CUSTOM_DOCTYPE, "Details", mode="Design")
			self.assertFalse(layout["site_layout"])
			self.assertTrue(get_site_layout(CUSTOM_DOCTYPE, "Details"))
			customize.reset_form_layout(CUSTOM_DOCTYPE, "Details", mode="Design")
		self.assertIsNone(get_site_layout(CUSTOM_DOCTYPE, "Details"))


class TestDesignPayload(IntegrationTestCase):
	def tearDown(self):
		frappe.db.rollback()
		frappe.clear_cache(doctype="CRM Deal")

	def test_design_payload(self):
		with developer_mode(True):
			page = doctype_page.get_doctype_page("CRM Deal", "Design")
		self.assertEqual(page["desk_only"], list(DESK_ONLY_KEYS))
		self.assertTrue(set(DESK_ONLY_KEYS) | set(DOCTYPE_ONLY_KEYS) <= set(page["settings"]))
		self.assertEqual((page["locked"], page["changed"]), ({}, []))
		self.assertEqual(set(page["lists"]), {"links", "actions", "states"})
		self.assertIsInstance(page["site_custom_fields"], int)
		self.assertNotIn("design_only", page)

	def test_design_reads_the_doctype_not_property_setters(self):
		with developer_mode(True):
			own = doctype_page.get_doctype_page("CRM Deal", "Design")["settings"]["allow_copy"]
			doctype_page.save_doctype_settings("CRM Deal", {"allow_copy": 1 - own}, "Customize")
			self.assertEqual(doctype_page.get_doctype_page("CRM Deal")["settings"]["allow_copy"], 1 - own)
			design = doctype_page.get_doctype_page("CRM Deal", "Design")
		self.assertEqual(design["settings"]["allow_copy"], own)

	def test_customize_notes_design_only_rows_and_export_counts(self):
		with developer_mode(True):
			page = doctype_page.get_doctype_page("CRM Deal", "Customize")
			self.assertEqual(page["design_only"], dict.fromkeys(DOCTYPE_ONLY_KEYS, "Edit in Design"))
			self.assertEqual(set(page["export"]), {"custom_fields", "property_setters", "layouts"})
		with developer_mode(False):
			page = doctype_page.get_doctype_page("CRM Deal")
			self.assertEqual(set(page["design_only"].values()), {"Needs developer mode"})
			self.assertNotIn("export", page)


class TestStandardDoctypeDesign(IntegrationTestCase):
	"""A standard doctype made for each test (DocType saves commit): Design writes its app files, which
	the cleanup removes."""

	def setUp(self):
		self.addCleanup(setattr, frappe.conf, "developer_mode", frappe.conf.developer_mode)
		frappe.conf.developer_mode = 1
		self.addCleanup(drop_standard_doctype)
		drop_standard_doctype()
		make_standard_doctype()

	def test_design_layout_is_the_app_file_without_site_fields(self):
		layout = customize.get_form_layout(STANDARD_DOCTYPE, "Details", mode="Design")
		fieldnames = {field["fieldname"] for field in layout["fields"]}
		self.assertIn("title", fieldnames)
		self.assertNotIn(SITE_FIELD, fieldnames)
		self.assertNotIn(SITE_FIELD, get_placed(layout))
		self.assertTrue(layout["is_default"] and not layout["site_layout"])
		self.assertIn(
			SITE_FIELD,
			{f["fieldname"] for f in customize.get_form_layout(STANDARD_DOCTYPE, "Details")["fields"]},
		)
		self.assertEqual(doctype_page.get_doctype_page(STANDARD_DOCTYPE, "Design")["site_custom_fields"], 1)

	def test_design_save_writes_the_app_file(self):
		set_site_layout(STANDARD_DOCTYPE, "Details", [{"name": "site", "columns": [{"fields": ["notes"]}]}])
		layout = customize.save_form_layout(STANDARD_DOCTYPE, "Details", sections=[SECTION], mode="Design")
		self.assertEqual(get_placed(layout), {"title"})
		self.assertTrue(layout["site_layout"])
		self.assertEqual(
			get_placed({"sections": get_sections(get_app_layout(STANDARD_DOCTYPE, "Details"))}), {"title"}
		)
		# the site's own row still draws on its records
		self.assertEqual(get_site_layout(STANDARD_DOCTYPE, "Details")[0]["name"], "site")
		self.assertEqual(customize.get_layout_parts(STANDARD_DOCTYPE)["changed"], ["Details"])
		self.assertEqual(customize.get_layout_parts(STANDARD_DOCTYPE, "Design")["changed"], [])

	def test_design_save_refuses_a_site_custom_field(self):
		sections = [{**SECTION, "columns": [{"name": "main_column", "fields": ["title", SITE_FIELD]}]}]
		with self.assertRaisesRegex(frappe.ValidationError, SITE_FIELD):
			customize.save_form_layout(STANDARD_DOCTYPE, "Details", sections=sections, mode="Design")
		self.assertIsNone(get_app_layout(STANDARD_DOCTYPE, "Details"))

	def test_design_has_no_reset(self):
		with self.assertRaisesRegex(frappe.ValidationError, "no reset"):
			customize.reset_form_layout(STANDARD_DOCTYPE, "Details", mode="Design")

	def test_design_field_writes_change_the_doctype(self):
		layout = customize.save_form_layout(
			STANDARD_DOCTYPE,
			"Details",
			fields={"title": {"label": "Name of thing"}},
			new_fields=[{"key": "new_1", "label": "Budget", "fieldtype": "Currency"}],
			mode="Design",
		)
		doc = frappe.get_doc("DocType", STANDARD_DOCTYPE)
		self.assertEqual(doc.get("fields", {"fieldname": "title"})[0].label, "Name of thing")
		self.assertTrue(doc.get("fields", {"fieldname": "budget"}))
		self.assertFalse(frappe.db.exists("Custom Field", {"dt": STANDARD_DOCTYPE, "fieldname": "budget"}))
		self.assertFalse(frappe.db.exists("Property Setter", {"doc_type": STANDARD_DOCTYPE}))
		budget = next(field for field in layout["fields"] if field["fieldname"] == "budget")
		self.assertTrue(budget["can_delete"])

		customize.delete_custom_field(STANDARD_DOCTYPE, "budget", mode="Design")
		self.assertFalse(frappe.get_doc("DocType", STANDARD_DOCTYPE).get("fields", {"fieldname": "budget"}))

	def test_rename_moves_values_settings_and_layouts(self):
		record = frappe.get_doc({"doctype": STANDARD_DOCTYPE, "title": "One", "notes": "kept"}).insert()
		customize.save_form_layout(STANDARD_DOCTYPE, "Details", sections=[SECTION], mode="Design")
		set_site_layout(
			STANDARD_DOCTYPE, "Side Panel", [{"name": "site", "columns": [{"fields": ["title"]}]}]
		)

		result = customize.rename_field(STANDARD_DOCTYPE, "title", "headline")

		self.assertEqual(result["layouts"], ["Details", "Side Panel"])
		self.assertEqual(
			result["written"],
			[
				"crm/fcrm/doctype/test_crm_design_thing/test_crm_design_thing.json",
				"crm/crm_pages/doctypes/test_crm_design_thing/layouts.json",
			],
		)
		self.assertEqual(frappe.db.get_value(STANDARD_DOCTYPE, record.name, "headline"), "One")
		self.assertEqual(frappe.db.get_value("DocType", STANDARD_DOCTYPE, "title_field"), "headline")
		self.assertEqual(
			get_sections(get_app_layout(STANDARD_DOCTYPE, "Details"))[0]["columns"][0]["fields"], ["headline"]
		)
		self.assertEqual(
			get_site_layout(STANDARD_DOCTYPE, "Side Panel")[0]["columns"][0]["fields"], ["headline"]
		)

	def test_design_saves_say_which_files_they_wrote(self):
		doctype_file = "crm/fcrm/doctype/test_crm_design_thing/test_crm_design_thing.json"
		layouts_file = "crm/crm_pages/doctypes/test_crm_design_thing/layouts.json"
		layout = customize.save_form_layout(
			STANDARD_DOCTYPE,
			"Details",
			sections=[SECTION],
			fields={"title": {"label": "Name of thing"}},
			mode="Design",
		)
		self.assertEqual(layout["written"], [doctype_file, layouts_file])
		track_seen = 1 - doctype_page.get_doctype_page(STANDARD_DOCTYPE, "Design")["settings"]["track_seen"]
		page = doctype_page.save_doctype_settings(STANDARD_DOCTYPE, {"track_seen": track_seen}, "Design")
		self.assertEqual(page["written"], [doctype_file])
		unchanged = doctype_page.save_doctype_settings(STANDARD_DOCTYPE, {"track_seen": track_seen}, "Design")
		self.assertEqual(unchanged["written"], [])
		self.assertNotIn(
			"written", customize.save_form_layout(STANDARD_DOCTYPE, "Details", sections=[SECTION])
		)

	def test_design_parts_say_which_app_ships_them(self):
		self.assertNotIn("shipped", customize.get_layout_parts(STANDARD_DOCTYPE))
		self.assertEqual(
			customize.get_layout_parts(STANDARD_DOCTYPE, "Design")["shipped"],
			{"Details": None, "Side Panel": None, "Quick Entry": None, "Required Fields": None},
		)
		customize.save_form_layout(STANDARD_DOCTYPE, "Details", sections=[SECTION], mode="Design")
		shipped = customize.get_layout_parts(STANDARD_DOCTYPE, "Design")["shipped"]
		self.assertEqual((shipped["Details"], shipped["Side Panel"]), ("Frappe CRM", None))

	def test_design_offers_every_type(self):
		title = get_field(customize.get_form_layout(STANDARD_DOCTYPE, "Details", mode="Design"), "title")
		self.assertIn("Link", title["allowed_fieldtypes"])
		self.assertNotIn(
			"Link",
			get_field(customize.get_form_layout(STANDARD_DOCTYPE, "Details"), "title")["allowed_fieldtypes"],
		)
		customize.save_form_layout(
			STANDARD_DOCTYPE, "Details", fields={"notes": {"fieldtype": "Data"}}, mode="Design"
		)
		self.assertEqual(frappe.get_meta(STANDARD_DOCTYPE).get_field("notes").fieldtype, "Data")

	def test_rename_refuses_a_taken_name(self):
		for taken in ("notes", SITE_FIELD, "title"):
			with self.assertRaises(frappe.ValidationError):
				customize.rename_field(STANDARD_DOCTYPE, "title", taken)

	def test_export_writes_customizations_and_layouts(self):
		set_site_layout(STANDARD_DOCTYPE, "Details", [{"name": "site", "columns": [{"fields": ["notes"]}]}])
		page = doctype_page.get_doctype_page(STANDARD_DOCTYPE, "Customize")
		self.assertEqual(page["export"]["custom_fields"], 1)
		self.assertEqual(page["export"]["layouts"], 1)

		result = doctype_page.export_doctype_customizations(STANDARD_DOCTYPE, "FCRM")

		self.assertEqual(
			result, {"path": "crm/fcrm/custom/test_crm_design_thing.json", "layouts": ["Details"]}
		)
		self.assertTrue(os.path.exists(get_customizations_path()))
		self.assertEqual(get_app_layout(STANDARD_DOCTYPE, "Details")[0]["name"], "site")
		self.assertIsNone(get_site_layout(STANDARD_DOCTYPE, "Details"))

	def test_design_writes_need_developer_mode(self):
		frappe.conf.developer_mode = 0
		with self.assertRaisesRegex(frappe.PermissionError, "developer mode"):
			customize.save_form_layout(STANDARD_DOCTYPE, "Details", sections=[SECTION], mode="Design")
		with self.assertRaisesRegex(frappe.PermissionError, "developer mode"):
			customize.rename_field(STANDARD_DOCTYPE, "title", "headline")
		with self.assertRaisesRegex(frappe.PermissionError, "developer mode"):
			doctype_page.export_doctype_customizations(STANDARD_DOCTYPE, "FCRM")


def get_sections(layout: list) -> list:
	return layout[0]["sections"] if layout and "sections" in layout[0] else layout


def get_field(layout: dict, fieldname: str) -> dict:
	return next(field for field in layout["fields"] if field["fieldname"] == fieldname)


def get_placed(layout: dict) -> set[str]:
	return {
		fieldname
		for section in layout["sections"]
		for column in section["columns"]
		for fieldname in column["fields"]
	}


def make_standard_doctype():
	frappe.get_doc(
		{
			"doctype": "DocType",
			"name": STANDARD_DOCTYPE,
			"module": "FCRM",
			"custom": 0,
			"autoname": "hash",
			"title_field": "title",
			"fields": [
				{"fieldname": "title", "label": "Title", "fieldtype": "Data"},
				{"fieldname": "notes", "label": "Notes", "fieldtype": "Small Text"},
			],
			"permissions": [{"role": "System Manager", "read": 1, "write": 1, "create": 1, "delete": 1}],
		}
	).insert()
	frappe.get_doc(
		{
			"doctype": "Custom Field",
			"dt": STANDARD_DOCTYPE,
			"fieldname": SITE_FIELD,
			"label": "Site only",
			"fieldtype": "Data",
		}
	).insert()
	frappe.db.commit()  # DocType changes are DDL and commit anyway  # nosemgrep


def drop_standard_doctype():
	frappe.db.rollback()
	frappe.set_user("Administrator")
	frappe.db.delete("Custom Field", {"dt": STANDARD_DOCTYPE})
	frappe.db.delete("CRM Fields Layout", {"dt": STANDARD_DOCTYPE})
	if frappe.db.exists("DocType", STANDARD_DOCTYPE):
		frappe.delete_doc("DocType", STANDARD_DOCTYPE, force=True)
	frappe.db.sql_ddl(f"drop table if exists `tab{STANDARD_DOCTYPE}`")  # nosemgrep
	frappe.db.commit()  # DocType changes are DDL and commit anyway  # nosemgrep
	shutil.rmtree(frappe.get_app_path("crm", "fcrm", "doctype", "test_crm_design_thing"), ignore_errors=True)
	remove_app_files()


def remove_app_files():
	shutil.rmtree(os.path.dirname(get_layouts_path("crm", STANDARD_DOCTYPE)), ignore_errors=True)
	if os.path.exists(get_customizations_path()):
		os.remove(get_customizations_path())


def get_customizations_path() -> str:
	return frappe.get_app_path("crm", "fcrm", "custom", "test_crm_design_thing.json")
