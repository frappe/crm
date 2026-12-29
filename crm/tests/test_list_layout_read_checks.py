import frappe

from crm.api.doc import get_data
from crm.api.kanban import LINK_COLUMN_LIMIT, get_link_column_names
from crm.api.views import get_views
from crm.fcrm.doctype.crm_fields_layout.crm_fields_layout import get_fields_layout, get_sidepanel_sections
from crm.fcrm.doctype.crm_view_settings.crm_view_settings import get_default_view_name, set_as_default
from crm.tests import CRMTestCase, load_crm_user_test_records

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
		{
			"doctype": "CRM View Settings",
			"label": f"Public {doctype}",
			"dt": doctype,
			"public": 1,
			"user": "",
			**values,
		}
	).insert(ignore_permissions=True)


def get_board(doctype, column_field, columns):
	view = {"view_type": "kanban"}
	return get_data(
		doctype, {}, "modified desc", column_field=column_field, kanban_columns=columns, view=view
	)


class ReadCheckTestCase(CRMTestCase):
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

	def make_deal(self, owner, lead):
		deal = frappe.get_doc({"doctype": "CRM Deal", "lead": lead.name, "deal_owner": owner})
		deal.flags.ignore_mandatory = True
		return deal.insert(ignore_permissions=True)

	def test_sales_user_gets_only_leads_they_see(self):
		frappe.set_user(SALES_USER)
		names = self.column_names()
		self.assertNotIn(self.other.name, names)
		for name in names:
			on_own_deal = frappe.get_list("CRM Deal", filters={"lead": name}, limit=1)
			self.assertTrue(frappe.has_permission("CRM Lead", "read", name) or on_own_deal, name)

	def test_columns_stop_at_the_limit_with_held_leads_first(self):
		leads = [self.make_lead(SALES_MANAGER) for _ in range(LINK_COLUMN_LIMIT + 1)]
		self.make_deal(SALES_MANAGER, leads[-1])
		frappe.set_user(SALES_MANAGER)
		names = self.column_names()
		self.assertEqual(len(names), LINK_COLUMN_LIMIT)
		# the newest lead would fall past the oldest 50, but a deal holds it
		self.assertIn(leads[-1].name, names)

	def test_given_columns_stop_at_the_limit(self):
		leads = [self.make_lead(SALES_MANAGER) for _ in range(LINK_COLUMN_LIMIT + 5)]
		columns = [{"name": lead.name} for lead in leads]
		hidden = [{"name": lead.name, "delete": True} for lead in leads]
		frappe.set_user(SALES_MANAGER)
		board = get_board("CRM Deal", "lead", columns + hidden)
		self.assertEqual(len(board["kanban_columns"]), 2 * LINK_COLUMN_LIMIT)

	def test_columns_need_a_link_or_select_field(self):
		with self.assertRaises(frappe.ValidationError):
			get_board("CRM Deal", "email", [{"name": "ada@example.com"}])

	def test_given_columns_keep_only_leads_the_user_sees(self):
		# a lead the user cannot read, but on a deal of theirs: its column holds that deal
		linked = self.make_lead(OTHER_SALES_USER)
		self.make_deal(SALES_USER, linked)
		columns = [{"name": lead.name} for lead in (self.mine, self.other, linked)]

		for user, expected in (
			(SALES_USER, {self.mine.name, linked.name}),
			(SALES_MANAGER, {lead["name"] for lead in columns}),
		):
			frappe.set_user(user)
			board = get_board("CRM Deal", "lead", [dict(column) for column in columns])
			self.assertEqual({column["name"] for column in board["kanban_columns"]}, expected)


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
		for doctype in ("CRM Lead", ""):
			with self.assertRaises(frappe.PermissionError, msg=doctype):
				get_views(doctype)

	def test_users_without_a_crm_role_get_no_views_of_doctypes_they_read(self):
		users = (make_website_user(), make_user("System User", [{"role": "Desk User"}]))
		for doctype in ("Contact", "Event", "ToDo"):
			make_view(doctype)
			for user in users:
				frappe.set_user(user.name)
				with self.assertRaises(frappe.PermissionError, msg=f"{doctype} {user.user_type}"):
					get_views(doctype)
				frappe.set_user("Administrator")

	def test_only_crm_users_set_a_default_view(self):
		frappe.set_user(make_website_user().name)
		with self.assertRaises(frappe.PermissionError):
			set_as_default(self.lead_view.name)
		frappe.set_user(SALES_USER)
		set_as_default(self.lead_view.name)
		self.assertEqual(get_default_view_name("CRM Lead"), str(self.lead_view.name))

	def test_sales_user_opens_a_public_view(self):
		view = make_view("ToDo")
		frappe.set_user(SALES_USER)
		self.assertIn(str(view.name), self.view_names("ToDo"))

	def test_sales_user_gets_public_views_of_readable_doctypes(self):
		frappe.set_user(SALES_USER)
		self.assertIn(str(self.lead_view.name), self.view_names("CRM Lead"))
		every = self.view_names("")
		self.assertIn(str(self.lead_view.name), every)
		self.assertNotIn(str(self.error_log_view.name), every)
		with self.assertRaises(frappe.PermissionError):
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
