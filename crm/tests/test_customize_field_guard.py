import frappe
from frappe.tests import IntegrationTestCase

from crm.api import customize
from crm.form_layout import fields as form_fields
from crm.tests.test_custom_field_delete import drop_custom_field
from crm.tests.test_doctype_page_api import CUSTOM_DOCTYPE, drop_custom_doctype, make_custom_doctype


class TestCoreDoctypeFieldGuard(IntegrationTestCase):
	"""Frappe's core doctypes take no field changes from the dialog; their layouts still save."""

	def test_field_writes_refused(self):
		self.assertEqual(form_fields.get_doctype_standing("User"), "core")
		self.assertFalse(form_fields.can_change_fields("User"))
		writes = (
			lambda: form_fields.create_field("User", {"label": "Guard Test", "fieldtype": "Data"}),
			lambda: form_fields.set_properties("User", "bio", {"label": "About"}),
			lambda: form_fields.delete_custom_field("User", "bio"),
			lambda: customize.save_form_layout("User", "Side Panel", fields={"bio": {"label": "About"}}),
			lambda: customize.delete_custom_field("User", "bio"),
		)
		for write in writes:
			with self.assertRaisesRegex(frappe.PermissionError, "Core DocTypes"):
				write()
		self.assertFalse(frappe.db.exists("Custom Field", {"dt": "User", "label": "Guard Test"}))

	def test_layout_saves_and_fields_show_why(self):
		sections = [{"name": "about", "label": "About", "columns": [{"name": "c", "fields": ["bio"]}]}]
		layout = customize.save_form_layout("User", "Side Panel", sections=sections)
		self.assertFalse(layout["can_change_fields"])
		self.assertEqual(layout["sections"][0]["columns"][0]["fields"], ["bio"])
		bio = next(field for field in layout["fields"] if field["fieldname"] == "bio")
		self.assertEqual(bio["cannot_delete_reason"], "Core DocTypes cannot be customized.")


class TestCustomDoctypeFieldGuard(IntegrationTestCase):
	"""A custom doctype's fields change on the DocType itself, not through Custom Field or Property Setter."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		make_custom_doctype()

	@classmethod
	def tearDownClass(cls):
		drop_custom_doctype()
		super().tearDownClass()

	def test_new_field_is_a_docfield(self):
		fieldname = form_fields.create_field(
			CUSTOM_DOCTYPE, {"label": "Guard Size", "fieldtype": "Int", "reqd": 1}
		)
		self.assertEqual(fieldname, "guard_size")
		self.assertEqual(get_docfield(fieldname, "fieldtype", "reqd"), ("Int", 1))
		self.assertTrue(frappe.db.has_column(CUSTOM_DOCTYPE, fieldname))
		self.assertFalse(frappe.db.exists("Custom Field", {"dt": CUSTOM_DOCTYPE}))

	def test_properties_set_the_docfield(self):
		form_fields.set_properties(CUSTOM_DOCTYPE, "notes", {"label": "Remarks", "read_only": 1})
		self.assertEqual(get_docfield("notes", "label", "read_only"), ("Remarks", 1))
		form_fields.set_properties(CUSTOM_DOCTYPE, "notes", {"read_only": 0})
		self.assertEqual(get_docfield("notes", "read_only"), (0,))
		self.assertFalse(frappe.db.exists("Property Setter", {"doc_type": CUSTOM_DOCTYPE}))

	def test_any_field_can_be_deleted(self):
		form_fields.create_field(CUSTOM_DOCTYPE, {"label": "Guard Gone", "fieldtype": "Data"})
		frappe.get_doc({"doctype": CUSTOM_DOCTYPE, "title": "One", "guard_gone": "x"}).insert()
		usage = customize.get_custom_field_usage(CUSTOM_DOCTYPE, "guard_gone")
		self.assertEqual((usage["can_delete"], usage["records_with_value"]), (True, 1))

		result = customize.delete_custom_field(CUSTOM_DOCTYPE, "guard_gone")
		self.assertTrue(result["deleted"])
		self.assertFalse(frappe.db.exists("DocField", {"parent": CUSTOM_DOCTYPE, "fieldname": "guard_gone"}))
		self.assertFalse(frappe.get_meta(CUSTOM_DOCTYPE).has_field("guard_gone"))


class TestStandardDoctypeFieldGuard(IntegrationTestCase):
	"""A standard doctype keeps Custom Fields and Property Setters."""

	def put_site_back(self):
		"""A new Custom Field alters the table, which commits: undo it."""
		frappe.db.rollback()
		drop_custom_field("custom_guard_standard")
		frappe.clear_cache(doctype="CRM Deal")
		frappe.db.commit()  # nosemgrep

	def test_unchanged(self):
		self.addCleanup(self.put_site_back)
		self.assertEqual(form_fields.get_doctype_standing("CRM Deal"), "standard")
		self.assertTrue(form_fields.can_change_fields("CRM Deal"))
		fieldname = form_fields.create_field("CRM Deal", {"label": "Guard Standard", "fieldtype": "Data"})
		self.assertTrue(frappe.db.exists("Custom Field", {"dt": "CRM Deal", "fieldname": fieldname}))
		form_fields.set_properties("CRM Deal", "next_step", {"label": "Guard Next"})
		self.assertTrue(
			frappe.db.exists(
				"Property Setter", {"doc_type": "CRM Deal", "field_name": "next_step", "property": "label"}
			)
		)
		usage = customize.get_custom_field_usage("CRM Deal", "next_step")
		self.assertEqual(usage["cannot_delete_reason"], "Only a custom field can be deleted")


def get_docfield(fieldname: str, *properties: str) -> tuple:
	row = frappe.db.get_value(
		"DocField", {"parent": CUSTOM_DOCTYPE, "fieldname": fieldname}, "*", as_dict=True
	)
	return tuple(row[key] for key in properties)
