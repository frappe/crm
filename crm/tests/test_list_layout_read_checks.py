import frappe
from frappe.tests import IntegrationTestCase

from crm.api.lists import get_kanban_view, get_list_view, get_views
from crm.api.lists.query import LINK_COLUMN_LIMIT, get_link_column_names
from crm.api.record.ui import get_fields_layout, get_sidepanel_sections
from crm.fcrm.doctype.crm_fields_layout import crm_fields_layout
from crm.tests import load_crm_user_test_records

SALES_USER = "crm.user1@example.com"
OTHER_SALES_USER = "crm.user2@example.com"
SALES_MANAGER = "crm.manager@example.com"


def make_website_user():
	return make_user("Website User")


def make_user(user_type, roles=None):
	return frappe.get_doc(
		{
			"doctype": "User",
			"email": f"no-crm-{frappe.generate_hash(length=6)}@example.com",
			"first_name": "No CRM",
			"user_type": user_type,
			"send_welcome_email": 0,
			"roles": roles or [],
		}
	).insert(ignore_permissions=True)


def make_view(doctype, **values):
	return frappe.get_doc(
		{"doctype": "CRM View Settings", "label": f"Public {doctype}", "dt": doctype, "public": 1, **values}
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
		self.assertNotIn(self.other.name, names)
		for name in names:
			self.assertTrue(frappe.has_permission("CRM Lead", "read", name), name)

	def test_sales_manager_gets_leads_unscoped(self):
		frappe.set_user(SALES_MANAGER)
		oldest = frappe.get_all("CRM Lead", order_by="modified asc", limit=LINK_COLUMN_LIMIT, pluck="name")
		self.assertEqual(self.column_names(), set(oldest))

	def test_built_in_pages_stop_at_the_column_limit(self):
		for _ in range(LINK_COLUMN_LIMIT + 1):
			self.make_lead(SALES_MANAGER)
		frappe.set_user(SALES_MANAGER)
		self.assertEqual(len(self.column_names()), LINK_COLUMN_LIMIT)

	def test_saved_view_columns_keep_only_leads_the_user_sees(self):
		# a lead the user cannot read, but on a deal of theirs: its column holds that deal
		linked = self.make_lead(OTHER_SALES_USER)
		deal = frappe.get_doc({"doctype": "CRM Deal", "lead": linked.name, "deal_owner": SALES_USER})
		deal.flags.ignore_mandatory = True
		deal.insert(ignore_permissions=True)
		columns = [{"name": lead.name} for lead in (self.mine, self.other, linked)]
		view = make_view(
			"CRM Deal", type="kanban", column_field="lead", kanban_columns=frappe.as_json(columns)
		)

		frappe.set_user(SALES_USER)
		board = get_kanban_view("CRM Deal", view_name=view.name)
		names = {column["name"] for column in board["columns"]} | set(board["hidden_columns"])
		self.assertEqual(names, {self.mine.name, linked.name})

		frappe.set_user(SALES_MANAGER)
		board = get_kanban_view("CRM Deal", view_name=view.name)
		self.assertEqual({column["name"] for column in board["columns"]}, {lead["name"] for lead in columns})


class TestViewsNeedRead(ReadCheckTestCase):
	"""Saved views follow read on their doctype."""

	def setUp(self):
		super().setUp()
		self.lead_view = make_view("CRM Lead")
		self.error_log_view = make_view("Error Log")

	def view_names(self, doctype):
		return {str(view.name) for view in get_views(doctype)}

	def test_website_user_gets_no_views(self):
		frappe.set_user(make_website_user().name)
		for doctype in ("CRM Lead", "", None):
			with self.assertRaises(frappe.PermissionError, msg=doctype):
				get_views(doctype)

	def test_users_without_a_crm_role_get_no_views_of_doctypes_they_read(self):
		users = (make_website_user(), make_user("System User", [{"role": "Desk User"}]))
		for doctype in ("Contact", "Event", "ToDo"):
			view = make_view(doctype)
			for user in users:
				frappe.set_user(user.name)
				for call in (lambda: get_views(doctype), lambda: get_list_view(doctype, view_name=view.name)):
					with self.assertRaises(frappe.PermissionError, msg=f"{doctype} {user.user_type}"):
						call()
				frappe.set_user("Administrator")

	def test_sales_user_opens_a_public_view(self):
		view = make_view("ToDo")
		frappe.set_user(SALES_USER)
		self.assertIn(str(view.name), self.view_names("ToDo"))
		self.assertEqual(get_list_view("ToDo", view_name=view.name)["view"]["name"], view.name)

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
