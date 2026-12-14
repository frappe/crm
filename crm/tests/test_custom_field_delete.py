import json

import frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_field
from frappe.tests import IntegrationTestCase

from crm.api.customize import delete_custom_field, get_custom_field_usage, get_form_layout
from crm.fcrm.doctype.crm_deal.test_crm_deal import create_test_deal
from crm.form_layout import fields as form_fields
from crm.form_layout.store import FormLayoutStore, without_field
from crm.tests.test_form_layout_api import make_user

FIELD = "custom_delete_test_tier"
APP_FIELD = "custom_delete_test_app"
TYPES = {"Details": "Data Fields", "Side Panel": "Side Panel", "Quick Entry": "Quick Entry"}


class TestCustomFieldDelete(IntegrationTestCase):
	"""A new Custom Field alters the table, which commits: each test puts the site back."""

	def setUp(self):
		frappe.set_user("Administrator")
		self.site_layouts = {
			type: frappe.db.get_value("CRM Fields Layout", {"dt": "CRM Deal", "type": type}, "layout")
			for type in TYPES.values()
		}
		self.addCleanup(self.put_site_back)
		form_fields.create_field("CRM Deal", {"label": "Delete Test Tier", "fieldtype": "Data"})
		for part in TYPES:
			FormLayoutStore("CRM Deal", part).write(json.dumps(layout_with(FIELD)))

	def put_site_back(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()
		for fieldname in (FIELD, APP_FIELD):
			drop_custom_field(fieldname)
		for type, layout in self.site_layouts.items():
			filters = {"dt": "CRM Deal", "type": type}
			if layout is None:
				frappe.db.delete("CRM Fields Layout", filters)
			else:
				frappe.db.set_value("CRM Fields Layout", filters, "layout", layout)
		frappe.db.commit()  # nosemgrep
		frappe.clear_cache(doctype="CRM Deal")

	def test_usage_counts_the_records_with_a_value(self):
		create_test_deal(**{FIELD: "Gold"})
		create_test_deal(**{FIELD: "Silver"})
		create_test_deal()

		usage = get_custom_field_usage("CRM Deal", FIELD)

		self.assertEqual(
			usage,
			{
				"fieldname": FIELD,
				"label": "Delete Test Tier",
				"can_delete": True,
				"cannot_delete_reason": "",
				"records_with_value": 2,
			},
		)

	def test_delete_takes_the_field_off_every_layout_and_keeps_the_values(self):
		deal = create_test_deal(**{FIELD: "Gold"})

		result = delete_custom_field("CRM Deal", FIELD)

		self.assertEqual(result["deleted"], True)
		self.assertEqual(sorted(result["layouts"]), sorted(TYPES.values()))
		self.assertFalse(frappe.db.exists("Custom Field", {"dt": "CRM Deal", "fieldname": FIELD}))
		for type in TYPES.values():
			stored = frappe.db.get_value("CRM Fields Layout", {"dt": "CRM Deal", "type": type}, "layout")
			self.assertNotIn(FIELD, stored)
		layout = get_form_layout("CRM Deal", "Details")
		self.assertNotIn(FIELD, [field["fieldname"] for field in layout["fields"]])
		self.assertEqual(frappe.db.get_value("CRM Deal", deal.name, FIELD), "Gold")

	def test_the_layout_lists_whether_a_field_can_be_deleted(self):
		fields = {field["fieldname"]: field for field in get_form_layout("CRM Deal", "Details")["fields"]}

		self.assertTrue(fields[FIELD]["can_delete"])
		self.assertFalse(fields["status"]["can_delete"])
		self.assertEqual(fields["status"]["cannot_delete_reason"], "Only a custom field can be deleted")

	def test_a_field_an_app_added_cannot_be_deleted(self):
		create_custom_field(
			"CRM Deal", {"fieldname": APP_FIELD, "label": "Delete Test App", "fieldtype": "Data"}
		)

		usage = get_custom_field_usage("CRM Deal", APP_FIELD)

		self.assertFalse(usage["can_delete"])
		self.assertEqual(usage["cannot_delete_reason"], "Added by an app")
		with self.assertRaises(frappe.PermissionError):
			delete_custom_field("CRM Deal", APP_FIELD)

	def test_only_administrator_deletes_a_field_administrator_made(self):
		frappe.set_user(make_user("custom-field-delete-admin@example.com", "System Manager"))

		usage = get_custom_field_usage("CRM Deal", FIELD)

		self.assertFalse(usage["can_delete"])
		self.assertEqual(usage["cannot_delete_reason"], "Only Administrator can delete it")
		with self.assertRaises(frappe.PermissionError):
			delete_custom_field("CRM Deal", FIELD)

	def test_a_sales_manager_cannot_delete_a_field(self):
		frappe.set_user(make_user("custom-field-delete-manager@example.com", "Sales Manager"))

		self.assertFalse(get_custom_field_usage("CRM Deal", FIELD)["can_delete"])
		with self.assertRaises(frappe.PermissionError):
			delete_custom_field("CRM Deal", FIELD)
		self.assertTrue(frappe.db.exists("Custom Field", {"dt": "CRM Deal", "fieldname": FIELD}))

	def test_a_standard_field_cannot_be_deleted(self):
		with self.assertRaises(frappe.PermissionError):
			delete_custom_field("CRM Deal", "status")


class TestWithoutField(IntegrationTestCase):
	def test_drops_a_field_from_every_shape_a_layout_has(self):
		stored = [
			{"name": "tab", "sections": [{"columns": [{"fields": ["status", "tier"]}]}]},
			{"name": "old", "fields": [{"fieldname": "tier"}, "website"]},
			{"label": "Contacts", "contacts": []},
		]

		self.assertTrue(without_field(stored, "tier"))
		self.assertEqual(stored[0]["sections"][0]["columns"][0]["fields"], ["status"])
		self.assertEqual(stored[1]["fields"], ["website"])
		self.assertFalse(without_field(stored, "tier"))


def layout_with(fieldname: str) -> list[dict]:
	return [
		{
			"name": "delete_test_section",
			"label": "Delete test",
			"columns": [{"name": "delete_test_column", "fields": ["status", fieldname]}],
		}
	]


def drop_custom_field(fieldname: str):
	"""Delete a test's Custom Field of CRM Deal and its column, which Frappe keeps, so the next run starts clean."""
	if name := frappe.db.exists("Custom Field", {"dt": "CRM Deal", "fieldname": fieldname}):
		frappe.delete_doc("Custom Field", name)
	if frappe.db.has_column("CRM Deal", fieldname):
		frappe.db.sql_ddl(f"alter table `tabCRM Deal` drop column `{fieldname}`")  # nosemgrep
