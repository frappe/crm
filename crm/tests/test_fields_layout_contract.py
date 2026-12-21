import inspect

import frappe
from frappe.tests import IntegrationTestCase

from crm.page_scripts.schema import PageSchema

SIDE_PANEL = "crm.api.record.ui.get_sidepanel_sections"
FIELDS_LAYOUT = "crm.api.record.ui.get_fields_layout"
OLD_PATHS = {
	"crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.get_sidepanel_sections": SIDE_PANEL,
	"crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.get_fields_layout": FIELDS_LAYOUT,
}


class TestFieldsLayoutContract(IntegrationTestCase):
	"""The frozen contract of the two layout reads the record pages call: path, arguments, response shape."""

	def test_paths_are_whitelisted_with_their_arguments(self):
		for path, arguments in (
			(SIDE_PANEL, ["doctype", "part"]),
			(FIELDS_LAYOUT, ["doctype", "type", "parent_doctype"]),
		):
			method = frappe.get_attr(path)
			self.assertIn(method, frappe.whitelisted, path)
			self.assertEqual(list(inspect.signature(method).parameters), arguments, path)

	def test_old_paths_still_answer(self):
		# released apps and scripts call the DocType module paths
		for old, new in OLD_PATHS.items():
			self.assertEqual(frappe.get_attr(old).replaced_by, new)
		self.assertEqual(
			frappe.call(next(iter(OLD_PATHS)), doctype="CRM Lead"),
			frappe.call(SIDE_PANEL, doctype="CRM Lead"),
		)
		old_layout = frappe.call(list(OLD_PATHS)[1], doctype="ToDo", type="Data Fields")
		new_layout = frappe.call(FIELDS_LAYOUT, doctype="ToDo", type="Data Fields")
		self.assertEqual(get_fieldnames(old_layout), get_fieldnames(new_layout))

	def test_old_paths_take_get_and_post_as_released_frontends_send(self):
		for old in OLD_PATHS:
			methods = frappe.allowed_http_methods_for_whitelisted_func[frappe.get_attr(old)]
			self.assertIn("POST", methods, old)
			self.assertIn("GET", methods, old)

	def test_page_script_section_source_takes_a_get(self):
		# the page script engine reads a script's section names from the schema's source with a GET
		source = PageSchema("CRM Deal", "Form").get_dynamic("panelSections")["source"]
		self.assertEqual(source, SIDE_PANEL)
		method = frappe.get_attr(source)
		self.assertIn("GET", frappe.allowed_http_methods_for_whitelisted_func[method])

	def test_side_panel_sections_shape(self):
		# CRM Lead has a saved Side Panel layout; ToDo has none and gets one from meta
		for doctype, part in (
			("CRM Lead", "Side Panel"),
			("ToDo", "Side Panel"),
			("CRM Deal", "Inbox Panel"),
		):
			sections = frappe.call(SIDE_PANEL, doctype=doctype, part=part)
			self.assertIsInstance(sections, list, doctype)
			self.assertTrue(sections, doctype)
			for section in sections:
				self.assert_section(section, doctype)

	def test_fields_layout_shape(self):
		for doctype, layout_type in (
			("ToDo", "Side Panel"),
			("ToDo", "Data Fields"),
			("CRM Lead", "Side Panel"),
			("CRM Lead", "Inbox Panel"),
		):
			tabs = frappe.call(FIELDS_LAYOUT, doctype=doctype, type=layout_type)
			label = f"{doctype} {layout_type}"
			self.assertIsInstance(tabs, list, label)
			self.assertTrue(tabs, label)
			for tab in tabs:
				self.assertIsInstance(tab["name"], str, label)
				self.assertIsInstance(tab["sections"], list, label)
				for section in tab["sections"]:
					self.assert_columns(section, label)

	def assert_section(self, section, label):
		self.assertIsInstance(section["name"], str, label)
		self.assertIsInstance(section.get("label") or "", str, label)
		self.assert_columns(section, label)

	def assert_columns(self, section, label):
		self.assertIsInstance(section.get("columns", []), list, label)
		for column in section.get("columns", []):
			self.assertIsInstance(column["name"], str, label)
			for field in column["fields"]:
				self.assertIsInstance(field, dict, label)
				self.assertIsInstance(field["fieldname"], str, label)
				self.assertIsInstance(field["fieldtype"], str, label)


def get_fieldnames(tabs: list[dict]) -> list[str]:
	return [
		field["fieldname"]
		for tab in tabs
		for section in tab["sections"]
		for column in section.get("columns") or []
		for field in column["fields"]
	]
