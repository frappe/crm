import json

import frappe
from frappe.tests import IntegrationTestCase

from crm.api import list_view
from crm.api.list_defaults import MetaListDefaults
from crm.api.list_permissions import LIST_PERMISSION_TYPES
from crm.fcrm.doctype.crm_fields_layout.crm_fields_layout import get_fields_layout
from crm.fcrm.doctype.crm_view_settings import crm_view_settings
from crm.tests.test_generic_list_page import DOCTYPE, drop_test_doctype, make_test_doctype, make_voucher

LIST_VIEW = {
	"records": list,
	"columns": list,
	"default_column_widths": dict,
	"total": int,
	"total_capped": bool,
	"link_titles": dict,
	"permissions": dict,
	"view": dict,
}
# a cards view has no columns
CARDS_VIEW = {
	key: types for key, types in LIST_VIEW.items() if key not in ("columns", "default_column_widths")
}
LIST_VIEW_VIEW = {"name": (str, int, type(None)), "type": str, "filters": dict, "order_by": str}
LEAN_COLUMN = {"key": str, "label": str, "type": str, "width": (str, type(None))}
KANBAN_VIEW = {
	"columns": list,
	"hidden_columns": list,
	"total": int,
	"link_titles": dict,
	"permissions": dict,
	"view": dict,
}
KANBAN_COLUMN = {"name": str, "count": int, "total": int, "records": list}
KANBAN_VIEW_VIEW = {
	"name": (str, int, type(None)),
	"type": str,
	"filters": dict,
	"order_by": str,
	"column_field": (str, type(None)),
	"title_field": str,
	"card_fields": list,
}
VIEW_SETTINGS = {
	"label": str,
	"type": str,
	"dt": str,
	"route_name": (str, type(None)),
	"order_by": (str, type(None)),
	"group_by_field": (str, type(None)),
	"column_field": (str, type(None)),
	"filters": str,
	"columns": str,
	"rows": str,
	"kanban_columns": str,
	"kanban_fields": str,
}


class TestListApiContracts(IntegrationTestCase):
	"""The response keys and types of each list method this map changed; they are frozen."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		make_test_doctype()

	@classmethod
	def tearDownClass(cls):
		drop_test_doctype()
		super().tearDownClass()

	def setUp(self):
		frappe.set_user("Administrator")
		frappe.db.delete("CRM View Settings", {"dt": DOCTYPE})
		make_voucher("Contract voucher", kind="Small", parent_voucher=make_voucher("Parent voucher"))

	def tearDown(self):
		frappe.db.rollback()

	def assertShape(self, value, shape, name):
		self.assertEqual(set(value), set(shape), name)
		for key, types in shape.items():
			self.assertIsInstance(value[key], types, f"{name}.{key}")

	def assertTitlesAndPermissions(self, result):
		for key, title in result["link_titles"].items():
			self.assertRegex(key, r"^.+::.+$")
			self.assertIsInstance(title, str)
		self.assertEqual(list(result["permissions"]), list(LIST_PERMISSION_TYPES))
		self.assertTrue(all(isinstance(value, bool) for value in result["permissions"].values()))

	def test_get_list_view(self):
		for doctype, count_limit in ((DOCTYPE, 0), ("CRM Deal", 0), (DOCTYPE, 1)):
			result = list_view.get_list_view(doctype, count_limit=count_limit)
			self.assertShape(result, LIST_VIEW, "get_list_view")
			self.assertShape(result["view"], LIST_VIEW_VIEW | {"group_by_field": type(None)}, "view")
			for column in result["columns"]:
				self.assertShape(column, LEAN_COLUMN, "column")
			self.assertTitlesAndPermissions(result)

	def test_get_list_view_cards(self):
		result = list_view.get_list_view(DOCTYPE, view_type="cards", fields=["kind"])
		self.assertShape(result, CARDS_VIEW, "get_list_view cards")
		self.assertShape(result["view"], LIST_VIEW_VIEW | {"group_by_field": type(None)}, "view")
		self.assertEqual(result["view"]["type"], "cards")
		for record in result["records"]:
			self.assertLessEqual({"name", "kind"}, set(record))
		self.assertTitlesAndPermissions(result)

	def test_get_kanban_view(self):
		result = list_view.get_kanban_view(DOCTYPE)
		self.assertShape(result, KANBAN_VIEW, "get_kanban_view")
		self.assertShape(result["view"], KANBAN_VIEW_VIEW, "view")
		for column in result["columns"]:
			self.assertShape(column, KANBAN_COLUMN, "column")
		self.assertTitlesAndPermissions(result)

	def test_get_fields_layout(self):
		for doctype in (DOCTYPE, "CRM Deal"):
			tabs = get_fields_layout(doctype, "Quick Entry")
			self.assertIsInstance(tabs, list)
			for tab in tabs:
				self.assertIsInstance(tab["name"], str)
				for section in tab["sections"]:
					self.assertIsInstance(section["name"], str)
					for column in section["columns"]:
						self.assertIsInstance(column["name"], str)
						for field in column["fields"]:
							self.assertIsInstance(field["fieldname"], str)
							self.assertIsInstance(field["fieldtype"], str)

	def test_view_saves_return_the_saved_view(self):
		standard = crm_view_settings.create_or_update_standard_view({"doctype": DOCTYPE, "type": "list"})
		custom = crm_view_settings.create({"label": "Contract view", "doctype": DOCTYPE, "type": "kanban"})
		updated = crm_view_settings.update({"name": custom.name, "label": "Renamed", "doctype": DOCTYPE})

		for name, view in (("standard", standard), ("create", custom), ("update", updated)):
			self.assertEqual(view.doctype, "CRM View Settings", name)
			self.assertShape({key: view.get(key) for key in VIEW_SETTINGS}, VIEW_SETTINGS, name)
			self.assertIsInstance(json.loads(view.columns), list, name)


class TestGenericStandardViews(IntegrationTestCase):
	"""A generic doctype's saved standard view keeps its meta defaults."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		make_test_doctype()

	@classmethod
	def tearDownClass(cls):
		drop_test_doctype()
		super().tearDownClass()

	def setUp(self):
		frappe.set_user("Administrator")
		frappe.db.delete("CRM View Settings", {"dt": ("in", (DOCTYPE, "Note", "CRM Deal"))})

	def tearDown(self):
		frappe.db.rollback()

	def test_saved_list_view_keeps_the_meta_columns_and_sort(self):
		view = crm_view_settings.create_or_update_standard_view({"doctype": "Note", "type": "list"})
		self.assertEqual(view.order_by, MetaListDefaults(frappe.get_meta("Note")).order_by)

		self.assertTrue(list_view.get_list_view("Note", order_by=view.order_by)["columns"])

	def test_saved_group_by_keeps_the_select_field(self):
		view = crm_view_settings.create_or_update_standard_view({"doctype": DOCTYPE, "type": "group_by"})
		self.assertEqual(view.group_by_field, "kind")

	def test_saved_kanban_without_a_select_saves_no_column_field(self):
		view = crm_view_settings.create_or_update_standard_view({"doctype": "Note", "type": "kanban"})
		self.assertFalse(view.column_field)
		self.assertEqual(json.loads(view.kanban_columns), [])

	def test_saved_kanban_on_a_link_lists_readable_records(self):
		parent = make_voucher("Parent voucher")
		view = crm_view_settings.create_or_update_standard_view(
			{"doctype": DOCTYPE, "type": "kanban", "column_field": "parent_voucher"}
		)
		self.assertIn(parent, [column["name"] for column in json.loads(view.kanban_columns)])

	def test_built_in_views_keep_their_fixed_defaults(self):
		view = crm_view_settings.create_or_update_standard_view({"doctype": "CRM Deal", "type": "group_by"})
		self.assertEqual((view.order_by, view.group_by_field), ("modified desc", "owner"))
