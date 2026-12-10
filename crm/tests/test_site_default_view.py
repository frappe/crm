import json

import frappe
from frappe.tests import IntegrationTestCase

from crm.api.list_defaults import MetaListDefaults, get_default_list_columns
from crm.api.list_view import get_kanban_view, get_list_view, set_default_columns
from crm.fcrm.doctype.crm_deal.test_crm_deal import create_test_deal
from crm.fcrm.doctype.crm_view_settings import crm_view_settings
from crm.fcrm.doctype.crm_view_settings.site_defaults import (
	SITE_DEFAULT_COLUMNS,
	create_site_default_views,
	get_site_default_view,
)
from crm.tests import load_crm_user_test_records

# ToDo has no seeded site-default row
DOCTYPE = "ToDo"
VIEWS = "CRM View Settings"


def make_view(columns, user=None, view_type="list", dt=DOCTYPE):
	keys = [column["key"] for column in columns]
	return frappe.get_doc(
		doctype=VIEWS,
		label="List",
		dt=dt,
		type=view_type,
		user=user,
		is_standard=1,
		columns=json.dumps(columns),
		rows=json.dumps(["name", *keys]),
	).insert()


def column(key):
	return {"key": key, "label": key.title(), "type": "Data"}


def column_keys(result):
	return [column["key"] for column in result["columns"]]


def site_default_count(doctype):
	return frappe.db.count(
		VIEWS, {"dt": doctype, "type": "list", "is_standard": 1, "user": ["is", "not set"]}
	)


class TestColumnOrder(IntegrationTestCase):
	"""Columns come from the client, then the user's standard row, then the site-default row, then meta."""

	def setUp(self):
		frappe.set_user("Administrator")
		frappe.db.delete(VIEWS, {"dt": DOCTYPE})

	def test_each_source_comes_before_the_next(self):
		meta_keys = [column["key"] for column in MetaListDefaults(frappe.get_meta(DOCTYPE)).columns]
		self.assertEqual(column_keys(get_list_view(DOCTYPE)), meta_keys)

		make_view([column("description")])
		self.assertEqual(column_keys(get_list_view(DOCTYPE)), ["description"])

		make_view([column("priority")], user="Administrator")
		self.assertEqual(column_keys(get_list_view(DOCTYPE)), ["priority"])

		client = get_list_view(DOCTYPE, columns=[column("status")])
		self.assertEqual(column_keys(client), ["status"])

	def test_another_users_standard_row_is_not_the_site_default(self):
		make_view([column("priority")], user="Guest")
		meta_keys = [column["key"] for column in MetaListDefaults(frappe.get_meta(DOCTYPE)).columns]
		self.assertEqual(column_keys(get_list_view(DOCTYPE)), meta_keys)

	def test_a_view_type_without_a_row_uses_the_lists(self):
		make_view([column("description")])
		result = get_list_view(DOCTYPE, view_type="group_by", group_by_field="status")
		self.assertEqual(column_keys(result), ["description"])

		make_view([column("priority")], view_type="group_by")
		result = get_list_view(DOCTYPE, view_type="group_by", group_by_field="status")
		self.assertEqual(column_keys(result), ["priority"])

	def test_a_new_view_stores_the_site_default_columns(self):
		make_view([column("description")])
		self.assertEqual(
			get_default_list_columns(DOCTYPE), ([column("description")], ["name", "description"])
		)

		view = crm_view_settings.create({"doctype": DOCTYPE, "label": "Mine", "type": "list"})
		self.assertEqual([c["key"] for c in json.loads(view.columns)], ["description"])

	def test_a_view_with_default_columns_follows_the_site_default(self):
		site_default = make_view([column("description")])
		view = frappe.get_doc(
			doctype=VIEWS,
			label="Defaults",
			dt=DOCTYPE,
			type="list",
			user="Administrator",
			load_default_columns=1,
		).insert()

		site_default.columns = json.dumps([column("priority")])
		site_default.save()

		self.assertEqual(column_keys(get_list_view(DOCTYPE, view_name=view.name)), ["priority"])

	def test_the_kanban_rows_come_from_the_site_default(self):
		make_view([column("description")])
		result = get_kanban_view(DOCTYPE, filters={}, order_by="modified desc")
		for kanban_column in result["columns"]:
			for record in kanban_column["records"]:
				self.assertIn("description", record)


class TestSeeding(IntegrationTestCase):
	"""Install and the patch create one site-default list row per doctype, once."""

	def setUp(self):
		frappe.set_user("Administrator")
		frappe.db.delete(VIEWS, {"dt": ["in", list(SITE_DEFAULT_COLUMNS)], "user": ["is", "not set"]})

	def test_seeding_twice_keeps_one_row_with_no_widths(self):
		create_site_default_views()
		create_site_default_views()

		for doctype, columns in SITE_DEFAULT_COLUMNS.items():
			self.assertEqual(site_default_count(doctype), 1, doctype)
			stored = json.loads(frappe.db.get_value(VIEWS, {"dt": doctype, "is_standard": 1}, "columns"))
			self.assertEqual([c["key"] for c in stored], [c["key"] for c in columns], doctype)
			self.assertFalse(any(c.get("width") for c in stored), doctype)

	def test_an_edited_site_default_is_kept(self):
		make_view([column("lead_name")], dt="CRM Lead")
		create_site_default_views()

		self.assertEqual(site_default_count("CRM Lead"), 1)
		self.assertEqual(column_keys(get_list_view("CRM Lead", filters={"name": "none"})), ["lead_name"])

	def test_the_lead_list_keeps_its_old_columns(self):
		create_site_default_views()
		frappe.db.delete(VIEWS, {"dt": "CRM Lead", "user": "Administrator"})

		result = get_list_view("CRM Lead", filters={"name": "none"})
		self.assertEqual(
			column_keys(result),
			["lead_name", "organization", "status", "email", "mobile_no", "_assign", "modified"],
		)


class TestCellFields(IntegrationTestCase):
	"""A cell's second field loads whatever the columns: a Currency field's currency, the image."""

	def setUp(self):
		frappe.set_user("Administrator")

	def test_a_currency_column_loads_its_currency(self):
		deal = create_test_deal(organization="Cell Fields Org")
		result = get_list_view(
			"CRM Deal",
			filters={"name": deal.name},
			columns=[{"key": "annual_revenue", "label": "Revenue", "type": "Currency"}],
		)
		self.assertIn("currency", result["records"][0])

	def test_a_linked_list_loads_the_image_field(self):
		org = frappe.get_doc(doctype="CRM Organization", organization_name="Cell Fields Logo Org").insert()
		result = get_list_view(
			"CRM Organization", filters={"name": org.name}, columns=[column("organization_name")]
		)
		self.assertIn("organization_logo", result["records"][0])

	def test_a_data_import_file_loads_its_sheet_url(self):
		frappe.get_doc(
			doctype="Data Import", reference_doctype="CRM Lead", import_type="Insert New Records"
		).insert()
		result = get_list_view("Data Import", columns=[column("import_file")], page_length=1)
		self.assertIn("google_sheets_url", result["records"][0])


class TestSaveAsDefault(IntegrationTestCase):
	"""Save as default for everyone writes the site-default row's columns, order and widths only."""

	MANAGER = "crm.manager@example.com"
	SALES_USER = "crm.user1@example.com"

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		load_crm_user_test_records()

	def setUp(self):
		frappe.set_user("Administrator")
		frappe.db.delete(VIEWS, {"dt": DOCTYPE})

	def tearDown(self):
		frappe.set_user("Administrator")

	def test_a_sales_user_may_not(self):
		frappe.set_user(self.SALES_USER)
		with self.assertRaises(frappe.PermissionError):
			set_default_columns(DOCTYPE, [column("description")])

	def test_a_manager_creates_the_row_with_columns_order_and_widths(self):
		frappe.set_user(self.MANAGER)
		columns = [
			{**column("priority"), "width": "120px", "sortable": False},
			column("description"),
			{"key": "_assign", "label": "Assigned To", "type": "Text"},
		]

		set_default_columns(DOCTYPE, columns)

		view = frappe.get_doc(VIEWS, get_site_default_view(DOCTYPE))
		self.assertFalse(view.user)
		self.assertEqual(
			json.loads(view.columns),
			[
				{"key": "priority", "label": "Priority", "type": "Data", "width": "120px"},
				column("description"),
				{"key": "_assign", "label": "Assigned To", "type": "Text"},
			],
		)
		self.assertEqual(json.loads(view.rows), ["name", "priority", "description", "_assign"])

	def test_it_keeps_the_rows_filters_and_sort(self):
		view = make_view([column("description")])
		view.db_set({"filters": json.dumps({"status": "Open"}), "order_by": "priority asc"})
		frappe.set_user(self.MANAGER)

		set_default_columns(DOCTYPE, [column("priority"), column("description")])

		view.reload()
		self.assertEqual(site_default_count(DOCTYPE), 1)
		self.assertEqual([c["key"] for c in json.loads(view.columns)], ["priority", "description"])
		self.assertEqual(json.loads(view.filters), {"status": "Open"})
		self.assertEqual(view.order_by, "priority asc")

	def test_a_group_by_default_is_its_own_row(self):
		make_view([column("description")])
		frappe.set_user(self.MANAGER)

		set_default_columns(DOCTYPE, [column("priority")], view_type="group_by")

		self.assertEqual(column_keys(get_list_view(DOCTYPE, view_type="group_by")), ["priority"])
		self.assertEqual(column_keys(get_list_view(DOCTYPE)), ["description"])

	def test_a_user_with_their_own_columns_keeps_them(self):
		make_view([column("description")], user=self.SALES_USER)
		frappe.set_user(self.MANAGER)
		set_default_columns(DOCTYPE, [column("priority")])

		frappe.set_user(self.SALES_USER)
		self.assertEqual(column_keys(get_list_view(DOCTYPE)), ["description"])

	def test_an_unknown_field_or_a_value_that_is_not_text_is_refused(self):
		frappe.set_user(self.MANAGER)
		for columns in (
			[column("no_such_field")],
			[{"key": ["priority"], "label": "Priority"}],
			[{**column("priority"), "label": {"text": "Priority"}}],
		):
			with self.assertRaises(frappe.ValidationError):
				set_default_columns(DOCTYPE, columns)
		self.assertIsNone(get_site_default_view(DOCTYPE))

	def test_a_doctype_that_does_not_open_in_crm_is_refused(self):
		frappe.set_user("Administrator")
		with self.assertRaises(frappe.DoesNotExistError):
			set_default_columns("Has Role", [column("role")])
