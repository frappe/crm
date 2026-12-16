import frappe
from frappe.tests import IntegrationTestCase

from crm.api.lists import get_views
from crm.api.lists.query import get_link_column_names
from crm.api.record.ui import get_fields_layout, get_sidepanel_sections
from crm.fcrm.doctype.crm_fields_layout import crm_fields_layout
from crm.tests import load_crm_user_test_records

SALES_USER = "crm.user1@example.com"
OTHER_SALES_USER = "crm.user2@example.com"
SALES_MANAGER = "crm.manager@example.com"


def make_website_user():
	return frappe.get_doc(
		{
			"doctype": "User",
			"email": f"website-{frappe.generate_hash(length=6)}@example.com",
			"first_name": "Website",
			"user_type": "Website User",
			"send_welcome_email": 0,
		}
	).insert(ignore_permissions=True)


class ReadCheckTestCase(IntegrationTestCase):
	def setUp(self):
		load_crm_user_test_records()
		frappe.set_user("Administrator")
		self.addCleanup(frappe.set_user, "Administrator")

	def tearDown(self):
		frappe.db.rollback()


class TestKanbanLinkColumns(ReadCheckTestCase):
	"""A Link column kanban lists only the linked records the user can read."""

	def setUp(self):
		super().setUp()
		self.mine = self.make_lead(SALES_USER)
		self.other = self.make_lead(OTHER_SALES_USER)

	def make_lead(self, owner):
		return frappe.get_doc({"doctype": "CRM Lead", "first_name": "Kanban", "lead_owner": owner}).insert(
			ignore_permissions=True
		)

	def column_names(self):
		return {column["name"] for column in get_link_column_names("CRM Deal", "CRM Lead", "lead")}

	def test_sales_user_gets_only_leads_they_can_read(self):
		frappe.set_user(SALES_USER)
		names = self.column_names()
		self.assertIn(self.mine.name, names)
		self.assertNotIn(self.other.name, names)

	def test_sales_manager_gets_every_lead(self):
		frappe.set_user(SALES_MANAGER)
		self.assertLessEqual({self.mine.name, self.other.name}, self.column_names())


class TestViewsNeedRead(ReadCheckTestCase):
	"""Saved views follow read on their doctype."""

	def setUp(self):
		super().setUp()
		self.lead_view = self.make_view("CRM Lead")
		self.error_log_view = self.make_view("Error Log")

	def make_view(self, doctype):
		return frappe.get_doc(
			{"doctype": "CRM View Settings", "label": f"Public {doctype}", "dt": doctype, "public": 1}
		).insert(ignore_permissions=True)

	def view_names(self, doctype):
		return {str(view.name) for view in get_views(doctype)}

	def test_website_user_gets_no_views(self):
		frappe.set_user(make_website_user().name)
		for doctype in ("CRM Lead", "", None):
			with self.assertRaises(frappe.PermissionError, msg=doctype):
				get_views(doctype)

	def test_sales_user_gets_public_views_of_readable_doctypes(self):
		frappe.set_user(SALES_USER)
		self.assertIn(str(self.lead_view.name), self.view_names("CRM Lead"))
		every = self.view_names("")
		self.assertIn(str(self.lead_view.name), every)
		self.assertNotIn(str(self.error_log_view.name), every)
		# Error Log does not open in CRM, so it is refused before its read check
		with self.assertRaises((frappe.PermissionError, frappe.DoesNotExistError)):
			get_views("Error Log")

	def test_system_manager_gets_every_public_view(self):
		frappe.set_user("crm.admin@example.com")
		self.assertLessEqual({str(self.lead_view.name), str(self.error_log_view.name)}, self.view_names(""))


class TestLayoutsNeedRead(ReadCheckTestCase):
	"""Fields layouts and side panel sections are for users who can read the doctype."""

	def test_website_user_gets_no_layout(self):
		frappe.set_user(make_website_user().name)
		calls = (
			lambda: get_fields_layout("CRM Lead", "Side Panel"),
			lambda: get_sidepanel_sections("CRM Lead"),
			lambda: crm_fields_layout.get_fields_layout("CRM Lead", "Side Panel"),
			lambda: crm_fields_layout.get_sidepanel_sections("CRM Lead"),
			lambda: get_fields_layout("CRM Products", "Grid Row", "CRM Deal"),
		)
		for call in calls:
			with self.assertRaises(frappe.PermissionError):
				call()

	def test_sales_user_gets_layouts(self):
		frappe.set_user(SALES_USER)
		self.assertTrue(get_fields_layout("CRM Lead", "Side Panel"))
		self.assertIsInstance(get_sidepanel_sections("CRM Lead"), list)
		self.assertTrue(get_fields_layout("CRM Products", "Grid Row", "CRM Deal"))

	def test_child_table_layout_needs_its_real_parent(self):
		frappe.set_user(SALES_USER)
		for parent in (None, "CRM Task"):
			with self.assertRaises(frappe.PermissionError, msg=parent):
				get_fields_layout("CRM Products", "Grid Row", parent)
