# Copyright (c) 2024, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

import json
from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from crm.api.record import ui
from crm.api.record.fields_layout import (
	get_default_layout,
	get_fields_layout,
	get_sidepanel_sections,
)
from crm.fcrm.doctype.crm_fields_layout import crm_fields_layout
from crm.fcrm.doctype.crm_fields_layout.side_panel import get_default_side_panel
from crm.tests.test_record_api import DeprecatedPathRules

SAVED_LAYOUT = [
	{"name": "first_tab", "sections": [{"name": "s", "columns": [{"name": "c", "fields": ["status"]}]}]}
]


class TestCRMFieldsLayout(IntegrationTestCase):
	def tearDown(self):
		frappe.db.rollback()

	def _save_layout(self, doctype, type, layout):
		if frappe.db.exists("CRM Fields Layout", {"dt": doctype, "type": type}):
			doc = frappe.get_doc("CRM Fields Layout", {"dt": doctype, "type": type})
		else:
			doc = frappe.new_doc("CRM Fields Layout")
			doc.dt = doctype
			doc.type = type
		doc.layout = json.dumps(layout)
		doc.save()

	def test_sidepanel_drops_unresolved_fieldnames(self):
		"""A fieldname that no longer exists on the doctype (e.g. a deleted custom
		field) must not be passed through as a bare string."""
		self._save_layout(
			"CRM Lead",
			"Side Panel",
			[
				{
					"label": "Details",
					"name": "details_section",
					"columns": [{"name": "column_1", "fields": ["first_name", "custom_deleted_field"]}],
				}
			],
		)

		sections = get_sidepanel_sections("CRM Lead")
		fields = sections[0]["columns"][0]["fields"]

		self.assertEqual([f["fieldname"] for f in fields], ["first_name"])
		self.assertTrue(all(isinstance(f, dict) for f in fields))

	def test_sidepanel_without_a_layout_comes_from_the_first_section(self):
		"""ToDo has no Side Panel layout: its first section's fields, without the long description."""
		sections = get_sidepanel_sections("ToDo")

		self.assertEqual(len(sections), 1)
		fieldnames = [field["fieldname"] for field in sections[0]["columns"][0]["fields"]]
		self.assertEqual(fieldnames, ["status", "priority", "color", "date", "allocated_to"])

	def test_sidepanel_from_meta_is_marked_default(self):
		"""The generic desktop record page shows only a saved layout, so it must tell the two apart."""
		self.assertTrue(all(section["is_default"] for section in get_sidepanel_sections("ToDo")))

		self._save_layout(
			"ToDo",
			"Side Panel",
			[
				{
					"label": "Details",
					"name": "details_section",
					"columns": [{"name": "c", "fields": ["status"]}],
				}
			],
		)
		self.assertNotIn("is_default", get_sidepanel_sections("ToDo")[0])

	def test_sidepanel_editor_layout_is_not_marked_default(self):
		"""What the editor saves must never carry the fallback mark."""
		section = get_fields_layout("ToDo", "Side Panel")[0]["sections"][0]
		self.assertNotIn("is_default", section)

	def test_sidepanel_with_an_empty_layout_also_comes_from_meta(self):
		self._save_layout("ToDo", "Side Panel", [])

		fields = get_sidepanel_sections("ToDo")[0]["columns"][0]["fields"]
		self.assertEqual(fields[0]["fieldname"], "status")

	def test_sidepanel_editor_opens_with_the_same_fields(self):
		tabs = get_fields_layout("ToDo", "Side Panel")

		fields = tabs[0]["sections"][0]["columns"][0]["fields"]
		self.assertEqual(
			[field["fieldname"] for field in fields], ["status", "priority", "color", "date", "allocated_to"]
		)

	def test_default_sidepanel_leaves_out_title_image_hidden_tables_and_long_text(self):
		meta = frappe._dict(
			title_field="title",
			image_field="image",
			fields=[
				frappe._dict(fieldname="intro", fieldtype="Section Break"),
				frappe._dict(fieldname="title", fieldtype="Data"),
				frappe._dict(fieldname="image", fieldtype="Attach Image"),
				frappe._dict(fieldname="code", fieldtype="Data"),
				frappe._dict(fieldname="secret", fieldtype="Data", hidden=1),
				frappe._dict(fieldname="notes", fieldtype="Small Text"),
				frappe._dict(fieldname="items", fieldtype="Table"),
				frappe._dict(fieldname="column", fieldtype="Column Break"),
				frappe._dict(fieldname="amount", fieldtype="Currency"),
				frappe._dict(fieldname="more", fieldtype="Section Break"),
				frappe._dict(fieldname="later", fieldtype="Data"),
			],
		)
		with patch("frappe.get_meta", return_value=meta):
			sections = get_default_side_panel("Any")

		self.assertEqual(sections[0]["columns"][0]["fields"], ["code", "amount"])

	def test_default_sidepanel_is_empty_when_no_field_fits(self):
		meta = frappe._dict(
			title_field="title",
			image_field=None,
			fields=[frappe._dict(fieldname="title", fieldtype="Data")],
		)
		with patch("frappe.get_meta", return_value=meta):
			self.assertEqual(get_default_side_panel("Any"), [])

	def test_default_layout_names_tabs_after_their_tab_breaks(self):
		meta = frappe._dict(
			fields=[
				frappe._dict(fieldname="title", fieldtype="Data"),
				frappe._dict(fieldname="billing_tab", fieldtype="Tab Break", label="Billing"),
				frappe._dict(fieldname="amount", fieldtype="Currency"),
				frappe._dict(fieldname="more_info", fieldtype="Tab Break"),
				frappe._dict(fieldname="notes", fieldtype="Data"),
			]
		)
		with patch("frappe.get_meta", return_value=meta):
			tabs = get_default_layout("Any")

		# untranslated: the page translates labels; an unlabelled Tab Break is named from its fieldname
		self.assertEqual([tab.get("label") for tab in tabs], ["Details", "Billing", "More Info"])

	def test_default_layout_leaves_a_lone_tab_unnamed(self):
		meta = frappe._dict(
			fields=[
				frappe._dict(fieldname="main_tab", fieldtype="Tab Break", label="Main"),
				frappe._dict(fieldname="title", fieldtype="Data"),
			]
		)
		with patch("frappe.get_meta", return_value=meta):
			tabs = get_default_layout("Any")

		self.assertEqual(len(tabs), 1)
		self.assertNotIn("label", tabs[0])

	def test_fields_layout_drops_unresolved_fieldnames(self):
		self._save_layout(
			"CRM Lead",
			"Quick Entry",
			[
				{
					"name": "first_tab",
					"sections": [
						{
							"name": "section_1",
							"columns": [
								{
									"name": "column_1",
									"fields": ["first_name", "custom_deleted_field", "email"],
								}
							],
						}
					],
				}
			],
		)

		tabs = get_fields_layout("CRM Lead", "Quick Entry")
		fields = tabs[0]["sections"][0]["columns"][0]["fields"]

		self.assertEqual([f["fieldname"] for f in fields], ["first_name", "email"])
		self.assertTrue(all(isinstance(f, dict) for f in fields))

	def _get_stored_layout(self, doctype, type):
		return json.loads(frappe.db.get_value("CRM Fields Layout", {"dt": doctype, "type": type}, "layout"))

	def test_patch_converts_legacy_field_dicts(self):
		"""Quick Entry layouts seeded in June 2024 keep some fields as dicts keyed by `name`."""
		from crm.patches.v1_0.normalize_layout_field_entries import execute

		self._save_layout(
			"CRM Deal",
			"Quick Entry",
			[
				{
					"name": "organization_details_section",
					"columns": [
						{
							"name": "column_1",
							"fields": [
								{"label": "Organization Name", "name": "organization_name", "type": "Data"},
								"website",
							],
						},
						{"name": "column_2", "fields": []},
					],
				}
			],
		)

		execute()

		stored = self._get_stored_layout("CRM Deal", "Quick Entry")
		self.assertEqual(stored[0]["columns"][0]["fields"], ["organization_name", "website"])

		columns = get_fields_layout("CRM Deal", "Quick Entry")[0]["sections"][0]["columns"]
		self.assertEqual([f["fieldname"] for f in columns[0]["fields"]], ["organization_name", "website"])

	def test_patch_handles_tabbed_layouts_and_prefers_fieldname(self):
		from crm.patches.v1_0.normalize_layout_field_entries import execute

		self._save_layout(
			"CRM Deal",
			"Data Fields",
			[
				{
					"name": "first_tab",
					"sections": [
						{
							"name": "details_section",
							"columns": [
								{
									"name": "column_1",
									"fields": [
										{"fieldname": "website", "name": "a1b2c3"},
										{"label": "Unidentifiable"},
										"territory",
									],
								}
							],
						}
					],
				}
			],
		)

		execute()

		stored = self._get_stored_layout("CRM Deal", "Data Fields")
		self.assertEqual(stored[0]["sections"][0]["columns"][0]["fields"], ["website", "territory"])


class TestFieldsLayoutDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = crm_fields_layout
	moved = frozenset({"get_fields_layout", "get_sidepanel_sections", "save_fields_layout"})


class TestSaveFieldsLayout(IntegrationTestCase):
	def tearDown(self):
		frappe.db.rollback()

	def test_saves_a_list_and_returns_it(self):
		self.assertEqual(ui.save_fields_layout("ToDo", "Data Fields", SAVED_LAYOUT), SAVED_LAYOUT)
		stored = frappe.db.get_value("CRM Fields Layout", {"dt": "ToDo", "type": "Data Fields"}, "layout")
		self.assertEqual(json.loads(stored), SAVED_LAYOUT)

	def test_old_path_takes_and_returns_json_text(self):
		saved = crm_fields_layout.save_fields_layout("ToDo", "Grid Row", json.dumps(SAVED_LAYOUT))
		self.assertEqual(json.loads(saved), SAVED_LAYOUT)
		self.assertEqual(
			get_fields_layout("ToDo", "Grid Row")[0]["sections"][0]["columns"][0]["fields"][0]["fieldname"],
			"status",
		)

	def test_needs_write_on_fields_layout(self):
		frappe.set_user("Guest")
		try:
			self.assertRaises(
				frappe.PermissionError, ui.save_fields_layout, "ToDo", "Data Fields", SAVED_LAYOUT
			)
		finally:
			frappe.set_user("Administrator")
