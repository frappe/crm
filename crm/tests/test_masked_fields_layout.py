import frappe
from frappe.custom.doctype.property_setter.property_setter import make_property_setter
from frappe.tests import IntegrationTestCase

from crm.api.record.fields_layout import get_fields_layout, get_sidepanel_sections
from crm.tests.test_activity_permlevel import make_user

DOCTYPE = "CRM Deal"
REP = "rep@masked.test"


class TestMaskedFieldsLayout(IntegrationTestCase):
	"""A field the server masks for the user (DocField mask) comes in the layouts as masked and read-only."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		make_user(REP, roles=["Sales User"])

	def setUp(self):
		frappe.db.savepoint("test_masked_fields_layout")

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback(save_point="test_masked_fields_layout")
		forget_masked_fields()

	def test_data_fields_mark_a_masked_field(self):
		fieldname = mask_first_field(get_fields_layout(DOCTYPE, "Data Fields"))
		field = find_field(self.as_rep(get_fields_layout, DOCTYPE, "Data Fields"), fieldname)
		self.assertEqual((field.get("masked"), field.get("read_only")), (1, 1))

	def test_side_panel_marks_a_masked_field(self):
		sections = get_sidepanel_sections(DOCTYPE)
		fieldname = mask_first_field([{"sections": sections}])
		field = find_field([{"sections": self.as_rep(get_sidepanel_sections, DOCTYPE)}], fieldname)
		self.assertEqual((field.get("masked"), field.get("read_only")), (1, 1))

	def test_administrator_sees_the_field_unmasked(self):
		fieldname = mask_first_field(get_fields_layout(DOCTYPE, "Data Fields"))
		field = find_field(get_fields_layout(DOCTYPE, "Data Fields"), fieldname)
		self.assertFalse(field.get("masked"))

	def as_rep(self, read, *args):
		frappe.set_user(REP)
		try:
			return read(*args)
		finally:
			frappe.set_user("Administrator")


def mask_first_field(tabs):
	"""Masks the layout's first editable field and returns its fieldname."""
	field = next(
		field
		for field in iter_fields(tabs)
		if not field.get("read_only") and field.fieldtype in ("Data", "Currency", "Date", "Int")
	)
	make_property_setter(DOCTYPE, field.fieldname, "mask", 1, "Check")
	frappe.clear_cache(doctype=DOCTYPE)
	forget_masked_fields()
	return field.fieldname


def forget_masked_fields():
	# Meta.get_masked_fields caches per user in Redis, which a rollback does not undo
	for user in (REP, "Administrator"):
		frappe.cache.delete_value(f"masked_fields::{DOCTYPE}::::{user}")


def find_field(tabs, fieldname):
	return next(field for field in iter_fields(tabs) if field.fieldname == fieldname)


def iter_fields(tabs):
	for tab in tabs:
		for section in tab.get("sections") or []:
			for column in section.get("columns") or []:
				yield from column.get("fields") or []
