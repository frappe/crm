import json

import frappe
from frappe.tests import IntegrationTestCase

from crm.fcrm.doctype.crm_view_settings.site_defaults import SITE_DEFAULT_COLUMNS
from crm.patches.v1_0.set_data_import_list_defaults import OLD_COLUMNS, execute

DOCTYPE = "Data Import"
VIEWS = "CRM View Settings"


class TestDataImportListDefaultsPatch(IntegrationTestCase):
	"""The patch gives Data Import its new default columns, unless an admin changed them."""

	def setUp(self):
		frappe.set_user("Administrator")
		frappe.db.delete(VIEWS, {"dt": DOCTYPE})

	def make_site_default(self, columns):
		frappe.get_doc(
			doctype=VIEWS,
			label="List",
			type="list",
			dt=DOCTYPE,
			is_standard=1,
			columns=json.dumps(columns),
			rows=json.dumps(["name", *(c["key"] for c in columns)]),
		).insert(ignore_permissions=True)

	def stored(self, field):
		return json.loads(frappe.db.get_value(VIEWS, {"dt": DOCTYPE}, field))

	def test_the_old_defaults_get_the_new_ones(self):
		self.make_site_default(OLD_COLUMNS)

		execute()

		self.assertEqual(self.stored("columns"), SITE_DEFAULT_COLUMNS[DOCTYPE])
		self.assertEqual(
			self.stored("rows"),
			["name", "import_file", "reference_doctype", "status", "import_type", "owner", "modified"],
		)

	def test_columns_an_admin_changed_stay(self):
		widened = [{**OLD_COLUMNS[0], "width": "12rem"}, *OLD_COLUMNS[1:]]
		self.make_site_default(widened)

		execute()

		self.assertEqual(self.stored("columns"), widened)

	def test_a_site_with_no_rows_gets_none(self):
		execute()

		self.assertFalse(frappe.db.exists(VIEWS, {"dt": DOCTYPE}))

	def test_a_user_row_is_not_the_site_default(self):
		frappe.get_doc(
			doctype=VIEWS,
			label="List",
			type="list",
			dt=DOCTYPE,
			is_standard=1,
			user="Administrator",
			columns=json.dumps(OLD_COLUMNS),
		).insert(ignore_permissions=True)

		execute()

		self.assertEqual(self.stored("columns"), OLD_COLUMNS)
