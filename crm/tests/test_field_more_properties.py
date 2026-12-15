import json

import frappe
from frappe.tests import IntegrationTestCase

from crm.api.customize import get_form_layout, save_form_layout
from crm.fcrm.doctype.crm_deal.test_crm_deal import create_test_deal
from crm.form_layout import fields as form_fields
from crm.tests.test_custom_field_delete import drop_custom_field

FIELD = "custom_more_test_code"


class TestFieldMoreProperties(IntegrationTestCase):
	"""The panel's More group: properties per field, type changes in Customize Form's groups."""

	def setUp(self):
		frappe.set_user("Administrator")

	def tearDown(self):
		frappe.db.rollback()
		# the meta cached after a save still has the rolled back Property Setters
		frappe.clear_cache(doctype="CRM Deal")

	def put_site_back(self):
		"""A new Custom Field or a type change alters the table, which commits: undo both."""
		frappe.db.rollback()
		drop_custom_field(FIELD)
		frappe.db.delete(
			"Property Setter",
			{"doc_type": "CRM Deal", "field_name": "annual_revenue", "property": "fieldtype"},
		)
		frappe.clear_cache(doctype="CRM Deal")
		frappe.db.updatedb("CRM Deal")
		frappe.db.commit()  # nosemgrep

	def get_fields(self) -> dict:
		return {field["fieldname"]: field for field in get_form_layout("CRM Deal", "Details")["fields"]}

	def test_fields_carry_the_more_properties_and_the_types_they_can_become(self):
		fields = self.get_fields()

		self.assertEqual(fields["annual_revenue"]["allowed_fieldtypes"], ["Currency", "Float", "Percent"])
		self.assertEqual(fields["annual_revenue"]["non_negative"], 1)
		# a standard Data field never becomes a Select: Customize Form sets no options on it
		self.assertEqual(fields["website"]["allowed_fieldtypes"], ["Data", "Barcode", "Small Text", "Text"])
		for key in ("placeholder", "fetch_from", "unique", "set_only_once", "no_copy", "precision", "length"):
			self.assertIn(key, fields["website"])
		for key in (
			"fetch_if_empty",
			"link_filters",
			"ignore_user_permissions",
			"ignore_versioning",
			"in_import_template",
			"translatable",
			"ignore_xss_filter",
		):
			self.assertIn(key, fields["organization"])
		# a permission level is a number, 0 when not set
		self.assertEqual(fields["website"]["permlevel"], 0)

	def test_a_standard_field_takes_them_as_property_setters(self):
		save_form_layout(
			"CRM Deal",
			"Details",
			fields={"website": {"placeholder": "acme.com", "no_copy": 1, "set_only_once": 1}},
		)

		field = frappe.get_meta("CRM Deal").get_field("website")
		self.assertEqual((field.placeholder, field.no_copy, field.set_only_once), ("acme.com", 1, 1))

	def test_a_standard_field_takes_the_customize_form_properties(self):
		link_filters = json.dumps([["CRM Organization", "website", "is", "set"]])
		save_form_layout(
			"CRM Deal",
			"Details",
			fields={
				"organization": {
					"link_filters": link_filters,
					"ignore_user_permissions": 1,
					"fetch_if_empty": 1,
					"permlevel": "2",
					"ignore_versioning": 1,
					"in_import_template": 1,
				},
				"website": {"translatable": 1},
			},
		)

		meta = frappe.get_meta("CRM Deal")
		field = meta.get_field("organization")
		self.assertEqual(json.loads(field.link_filters), json.loads(link_filters))
		self.assertEqual(
			(
				field.ignore_user_permissions,
				field.fetch_if_empty,
				field.permlevel,
				field.ignore_versioning,
				field.in_import_template,
			),
			(1, 1, 2, 1, 1),
		)
		self.assertEqual(meta.get_field("website").translatable, 1)
		self.assertIn("organization", meta.ignore_versioning_fields)
		fields = self.get_fields()
		self.assertEqual(json.loads(fields["organization"]["link_filters"]), json.loads(link_filters))
		self.assertEqual(fields["organization"]["permlevel"], 2)

		# no filters and level 0 again
		save_form_layout(
			"CRM Deal", "Details", fields={"organization": {"link_filters": "", "permlevel": "0"}}
		)
		field = frappe.get_meta("CRM Deal").get_field("organization")
		self.assertFalse(field.link_filters)
		self.assertEqual(field.permlevel, 0)

	def test_a_custom_field_takes_the_customize_form_properties_on_itself(self):
		self.addCleanup(self.put_site_back)
		form_fields.create_field(
			"CRM Deal", {"label": "More Test Code", "fieldtype": "Text", "link_filters": ""}
		)

		save_form_layout(
			"CRM Deal",
			"Details",
			fields={
				FIELD: {
					"ignore_xss_filter": 1,
					"translatable": 1,
					"ignore_versioning": 1,
					"in_import_template": 1,
					"permlevel": "1",
				}
			},
		)

		custom = frappe.get_doc("Custom Field", {"dt": "CRM Deal", "fieldname": FIELD})
		self.assertFalse(custom.link_filters)
		self.assertEqual(
			(
				custom.ignore_xss_filter,
				custom.translatable,
				custom.ignore_versioning,
				custom.in_import_template,
				custom.permlevel,
			),
			(1, 1, 1, 1, 1),
		)

	def test_a_standard_field_takes_where_it_shows(self):
		save_form_layout(
			"CRM Deal",
			"Details",
			fields={
				"website": {
					"in_list_view": 1,
					"in_standard_filter": 1,
					"in_global_search": 1,
					"allow_in_quick_entry": 1,
					"print_hide": 1,
				},
				"annual_revenue": {"print_hide_if_no_value": 1},
			},
		)

		meta = frappe.get_meta("CRM Deal")
		field = meta.get_field("website")
		self.assertEqual(
			(
				field.in_list_view,
				field.in_standard_filter,
				field.in_global_search,
				field.allow_in_quick_entry,
				field.print_hide,
			),
			(1, 1, 1, 1, 1),
		)
		self.assertEqual(meta.get_field("annual_revenue").print_hide_if_no_value, 1)
		layout = get_form_layout("CRM Deal", "Details")
		self.assertIs(layout["is_submittable"], False)
		self.assertEqual(
			{key: layout_field(layout, "website")[key] for key in ("in_standard_filter", "print_hide")},
			{"in_standard_filter": 1, "print_hide": 1},
		)

	def test_a_custom_field_takes_where_it_shows_on_itself(self):
		self.addCleanup(self.put_site_back)
		form_fields.create_field(
			"CRM Deal", {"label": "More Test Code", "fieldtype": "Data", "link_filters": ""}
		)

		save_form_layout(
			"CRM Deal",
			"Details",
			fields={
				FIELD: {
					"in_global_search": 1,
					"in_list_view": 1,
					"allow_on_submit": 1,
					"print_width": "120px",
					"button_color": "",
				}
			},
		)

		custom = frappe.get_doc("Custom Field", {"dt": "CRM Deal", "fieldname": FIELD})
		self.assertEqual(
			(custom.in_global_search, custom.in_list_view, custom.allow_on_submit, custom.print_width),
			(1, 1, 1, "120px"),
		)

	def test_a_custom_link_field_takes_link_filters_and_drops_them(self):
		self.addCleanup(self.put_site_back)
		form_fields.create_field(
			"CRM Deal",
			{
				"label": "More Test Code",
				"fieldtype": "Link",
				"options": "CRM Organization",
				"link_filters": "",
			},
		)
		link_filters = json.dumps([["CRM Organization", "website", "is", "set"]])

		save_form_layout("CRM Deal", "Details", fields={FIELD: {"link_filters": link_filters}})
		custom = frappe.get_doc("Custom Field", {"dt": "CRM Deal", "fieldname": FIELD})
		self.assertEqual(json.loads(custom.link_filters), json.loads(link_filters))

		save_form_layout("CRM Deal", "Details", fields={FIELD: {"link_filters": ""}})
		self.assertFalse(frappe.db.get_value("Custom Field", custom.name, "link_filters"))

	def test_a_type_outside_its_group_is_refused(self):
		with self.assertRaises(frappe.ValidationError):
			save_form_layout("CRM Deal", "Details", fields={"website": {"fieldtype": "Int"}})
		with self.assertRaises(frappe.ValidationError):
			save_form_layout("CRM Deal", "Details", fields={"website": {"fieldtype": "Select"}})

	def test_a_standard_type_change_updates_the_table(self):
		self.addCleanup(self.put_site_back)

		save_form_layout("CRM Deal", "Details", fields={"annual_revenue": {"fieldtype": "Float"}})

		self.assertEqual(frappe.get_meta("CRM Deal").get_field("annual_revenue").fieldtype, "Float")

	def test_a_custom_field_takes_them_on_itself_and_its_column(self):
		self.addCleanup(self.put_site_back)
		form_fields.create_field("CRM Deal", {"label": "More Test Code", "fieldtype": "Data"})

		save_form_layout("CRM Deal", "Details", fields={FIELD: {"length": 200, "unique": 1}})

		custom = frappe.get_doc("Custom Field", {"dt": "CRM Deal", "fieldname": FIELD})
		self.assertEqual((custom.length, custom.unique), (200, 1))
		self.assertEqual(frappe.db.get_column_type("CRM Deal", FIELD), "varchar(200)")

	def test_a_shorter_length_than_a_value_is_refused(self):
		self.addCleanup(self.put_site_back)
		form_fields.create_field("CRM Deal", {"label": "More Test Code", "fieldtype": "Data", "length": 100})
		create_test_deal(**{FIELD: "x" * 80})

		with self.assertRaises(frappe.ValidationError):
			save_form_layout("CRM Deal", "Details", fields={FIELD: {"length": 70}})


def layout_field(layout: dict, fieldname: str) -> dict:
	return next(field for field in layout["fields"] if field["fieldname"] == fieldname)
