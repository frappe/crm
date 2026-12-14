import frappe
from frappe.tests import IntegrationTestCase

from crm.api import customize
from crm.api.customize import ui as customize_ui
from crm.tests.test_record_api import AgentApiRules

CUSTOMIZE_READS = frozenset({"get_form_layout", "get_layout_parts", "get_script_context", "get_scripts"})
CUSTOMIZE_WRITES = frozenset({"save_form_layout", "reset_form_layout", "save_script", "delete_script"})
UI_READS = frozenset({"get_link_targets", "get_sidebar", "get_sidebar_layer", "search_sidebar_doctypes"})
UI_WRITES = frozenset({"reorder_scripts", "save_sidebar_layer"})


class TestCustomizeApiRules(AgentApiRules, IntegrationTestCase):
	api_module = customize
	methods = CUSTOMIZE_READS | CUSTOMIZE_WRITES | {"check_script"}
	reads = CUSTOMIZE_READS
	# a script is too long for a query string
	reads_with_post = frozenset({"check_script"})


class TestCustomizeUiRules(AgentApiRules, IntegrationTestCase):
	api_module = customize_ui
	methods = UI_READS | UI_WRITES
	reads = UI_READS


class TestLayoutDoctypeGuard(IntegrationTestCase):
	"""The layout methods take a doctype with a record page, or a table's child doctype under one."""

	def test_record_page_and_record_dialog_doctypes(self):
		for doctype in ("CRM Deal", "CRM Lead", "CRM Task", "CRM Call Log", "FCRM Note"):
			layout = customize.get_form_layout(doctype, "Quick Entry")
			self.assertEqual(layout["doctype"], doctype)
			self.assertEqual(customize.get_layout_parts(doctype)["doctype"], doctype)

	def test_a_table_row_under_its_page_doctype(self):
		for parent in ("CRM Deal", "CRM Lead"):
			layout = customize.get_form_layout("CRM Products", "Grid Row", parent_doctype=parent)
			self.assertEqual(layout["doctype"], "CRM Products")
		layout = customize.reset_form_layout("CRM Products", "Grid Row", parent_doctype="CRM Deal")
		self.assertEqual(layout["part"], "Grid Row")

	def test_a_child_doctype_alone_is_refused(self):
		self.assertRaises(frappe.DoesNotExistError, customize.get_form_layout, "CRM Products", "Grid Row")
		self.assertRaises(frappe.DoesNotExistError, customize.reset_form_layout, "CRM Products", "Grid Row")
		self.assertRaises(frappe.DoesNotExistError, customize.get_layout_parts, "CRM Products")

	def test_a_child_doctype_under_a_parent_without_that_table_is_refused(self):
		with self.assertRaises(frappe.DoesNotExistError) as error:
			customize.get_form_layout("CRM Products", "Grid Row", parent_doctype="CRM Task")
		self.assertIn("is not a table of CRM Task", str(error.exception))
		self.assertRaises(
			frappe.DoesNotExistError,
			customize.save_form_layout,
			"CRM Products",
			"Grid Row",
			parent_doctype="CRM Task",
		)

	def test_a_parent_without_a_page_is_refused(self):
		self.assertRaises(
			frappe.DoesNotExistError,
			customize.get_form_layout,
			"CRM Products",
			"Grid Row",
			parent_doctype="FCRM Settings",
		)

	def test_singles_and_missing_doctypes_are_refused(self):
		for doctype in ("FCRM Settings", "No Such Doctype"):
			self.assertRaises(frappe.DoesNotExistError, customize.get_form_layout, doctype, "Details")
			self.assertRaises(frappe.DoesNotExistError, customize.reset_form_layout, doctype, "Details")


class TestSearchSidebarDoctypes(IntegrationTestCase):
	def test_limit_is_in_the_query(self):
		names = customize_ui.search_sidebar_doctypes("")
		self.assertEqual(len(names), 20)
		self.assertNotIn("CRM Products", names)
		self.assertNotIn("FCRM Settings", names)
