import json

import frappe
from frappe.tests import IntegrationTestCase

from crm.api.customize import get_form_layout, get_layout_parts, reset_form_layout, save_form_layout
from crm.form_layout.site_layout import PARTS, get_layout
from crm.form_layout.store import FormLayoutStore
from crm.tests.test_form_layout_api import make_user

QUICK_ENTRY = [
	{
		"name": "people_tab",
		"label": "People",
		"sections": [{"name": "who", "label": "Who", "columns": [{"name": "c1", "fields": ["first_name"]}]}],
	},
	{
		"name": "deal_tab",
		"label": "Deal",
		"sections": [{"name": "what", "label": "What", "columns": [{"name": "c2", "fields": ["status"]}]}],
	},
]
NEW_ROW_FIELD = "custom_form_layout_test_row_note"


class TestFormLayoutParts(IntegrationTestCase):
	"""The Customize dialog's parts beyond Details and Side Panel: Quick Entry, Required Fields and a
	table's Grid Row, kept per child doctype."""

	def setUp(self):
		frappe.set_user("Administrator")

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def stored(self, doctype, type):
		"""The layout a doctype draws: the site's, else its app file's."""
		return get_layout(doctype, PARTS[type])

	def test_quick_entry_keeps_its_tabs(self):
		FormLayoutStore("CRM Lead", "Quick Entry").write(json.dumps(QUICK_ENTRY))
		layout = get_form_layout("CRM Lead", "Quick Entry")
		self.assertEqual([tab["name"] for tab in layout["tabs"]], ["people_tab", "deal_tab"])

		first, second = layout["sections"]
		first["columns"][0]["fields"].append("last_name")
		save_form_layout("CRM Lead", "Quick Entry", sections=[first, second], tabs=layout["tabs"])

		stored = self.stored("CRM Lead", "Quick Entry")
		self.assertEqual([tab["label"] for tab in stored], ["People", "Deal"])
		self.assertEqual(stored[0]["sections"][0]["columns"][0]["fields"], ["first_name", "last_name"])

	def test_quick_entry_default_is_what_the_create_form_draws(self):
		layout = get_form_layout("CRM Task", "Quick Entry", default=True)
		fieldnames = [
			name for section in layout["sections"] for c in section["columns"] for name in c["fields"]
		]

		self.assertTrue(layout["is_default"])
		self.assertIn("title", fieldnames)

	def test_required_fields_default_asks_each_required_field_with_no_default(self):
		layout = get_form_layout("CRM Lead", "Required Fields", default=True)
		required = [
			field.fieldname
			for field in frappe.get_meta("CRM Lead").fields
			if field.reqd and not field.default
		]

		self.assertEqual([column["fields"] for column in layout["sections"][0]["columns"]], [required])

	def test_required_fields_keeps_the_layout_a_site_saved(self):
		saved = [
			{"name": "t", "sections": [{"name": "s", "columns": [{"name": "c", "fields": ["website"]}]}]}
		]
		FormLayoutStore("CRM Deal", "Required Fields").write(json.dumps(saved))

		layout = get_form_layout("CRM Deal", "Required Fields")
		self.assertFalse(layout["is_default"])
		self.assertEqual(layout["sections"][0]["columns"][0]["fields"], ["website"])

		reset_form_layout("CRM Deal", "Required Fields")
		self.assertIsNone(self.stored("CRM Deal", "Required Fields"))

	def test_a_row_layout_is_kept_for_the_child_doctype(self):
		layout = get_form_layout("CRM Products", "Grid Row", parent_doctype="CRM Deal")
		self.assertIn("product_code", {field["fieldname"] for field in layout["fields"]})

		section = layout["sections"][0]
		section["columns"] = [{"name": "only", "label": "", "fields": ["product_code", "qty"]}]
		save_form_layout(
			"CRM Products", "Grid Row", sections=[section], tabs=layout["tabs"], parent_doctype="CRM Deal"
		)

		# the Lead's Products table reads the same layout
		for parent in ("CRM Deal", "CRM Lead"):
			row = get_form_layout("CRM Products", "Grid Row", parent_doctype=parent)
			self.assertEqual(row["sections"][0]["columns"][0]["fields"], ["product_code", "qty"])

	def test_a_row_layout_needs_a_parent_the_user_can_read(self):
		frappe.set_user(make_user("form-layout-row-user@example.com", "Sales User"))

		self.assertTrue(get_form_layout("CRM Products", "Grid Row", parent_doctype="CRM Deal")["sections"])
		with self.assertRaises(frappe.PermissionError):
			get_form_layout("CRM Products", "Grid Row")

	def test_a_new_row_field_is_a_custom_field_of_the_child_doctype(self):
		self.addCleanup(self.remove_new_row_field, self.stored("CRM Products", "Grid Row"))
		layout = get_form_layout("CRM Products", "Grid Row", parent_doctype="CRM Deal")
		layout["sections"][0]["columns"][0]["fields"].append("new:1")

		saved = save_form_layout(
			"CRM Products",
			"Grid Row",
			sections=layout["sections"],
			tabs=layout["tabs"],
			new_fields=[{"key": "new:1", "label": "Form Layout Test Row Note", "fieldtype": "Data"}],
			parent_doctype="CRM Deal",
		)

		self.assertIn(NEW_ROW_FIELD, saved["sections"][0]["columns"][0]["fields"])
		self.assertTrue(frappe.db.exists("Custom Field", {"dt": "CRM Products", "fieldname": NEW_ROW_FIELD}))

	def remove_new_row_field(self, site_layout):
		"""A new Custom Field alters the table, which commits: put the site's field and layout back."""
		if name := frappe.db.exists("Custom Field", {"dt": "CRM Products", "fieldname": NEW_ROW_FIELD}):
			frappe.delete_doc("Custom Field", name)
		if site_layout is None:
			FormLayoutStore("CRM Products", "Grid Row").reset()
		else:
			FormLayoutStore("CRM Products", "Grid Row").write(json.dumps(site_layout))
		frappe.db.commit()  # nosemgrep
		frappe.clear_cache(doctype="CRM Products")

	def test_parts_list_each_table_with_where_it_is_placed_and_who_shares_it(self):
		details = [
			{"name": "t", "sections": [{"name": "s", "columns": [{"name": "c", "fields": ["products"]}]}]}
		]
		FormLayoutStore("CRM Deal", "Details").write(json.dumps(details))
		FormLayoutStore("CRM Deal", "Quick Entry").write(json.dumps(details))

		tables = {table["fieldname"]: table for table in get_layout_parts("CRM Deal")["tables"]}

		self.assertEqual(tables["products"]["doctype"], "CRM Products")
		self.assertEqual(tables["products"]["placed_in"], ["Details", "Quick Entry"])
		self.assertIn("CRM Lead", tables["products"]["used_by"])
		self.assertNotIn("CRM Deal", tables["products"]["used_by"])
		self.assertEqual(tables["contacts"]["placed_in"], [])

	def test_parts_say_which_layouts_this_site_changed(self):
		for part in ("Details", "Side Panel", "Quick Entry", "Required Fields"):
			FormLayoutStore("CRM Deal", part).reset()
		FormLayoutStore("CRM Products", "Grid Row").reset()
		self.assertEqual(get_layout_parts("CRM Deal")["changed"], [])

		FormLayoutStore("CRM Deal", "Required Fields").write(json.dumps(QUICK_ENTRY))
		FormLayoutStore("CRM Products", "Grid Row").write(json.dumps(QUICK_ENTRY))
		parts = get_layout_parts("CRM Deal")

		self.assertEqual(parts["changed"], ["Required Fields"])
		tables = {table["fieldname"]: table for table in parts["tables"]}
		self.assertTrue(tables["products"]["changed"])
		self.assertFalse(tables["contacts"]["changed"])

	def test_a_shipped_layout_saved_again_is_not_changed(self):
		FormLayoutStore("CRM Deal", "Quick Entry").reset()
		layout = get_form_layout("CRM Deal", "Quick Entry")
		save_form_layout("CRM Deal", "Quick Entry", sections=layout["sections"], tabs=layout["tabs"])

		self.assertNotIn("Quick Entry", get_layout_parts("CRM Deal")["changed"])

	def test_a_shared_child_lists_only_crm_doctypes(self):
		links = next(t for t in get_layout_parts("CRM Call Log")["tables"] if t["fieldname"] == "links")

		self.assertNotIn("Contact", links["used_by"])
		self.assertNotIn("Address", links["used_by"])

	def test_quick_entry_resets_to_the_create_form_crm_ships(self):
		FormLayoutStore("CRM Deal", "Quick Entry").write(json.dumps(QUICK_ENTRY))

		reset = reset_form_layout("CRM Deal", "Quick Entry")

		names = [section["name"] for section in reset["sections"]]
		self.assertIn("organization_section", names)
		default = get_form_layout("CRM Deal", "Quick Entry", default=True)
		self.assertEqual([section["name"] for section in default["sections"]], names)
		# the create form keeps the shipped sections its Choose existing switches use
		self.assertEqual(self.stored("CRM Deal", "Quick Entry")[0]["name"], "organization_section")
