import frappe
from frappe.tests import IntegrationTestCase

from crm.api import page_layout
from crm.fcrm.doctype.crm_deal.test_crm_deal import create_test_user_with_role
from crm.tests.test_record_api import AgentApiRules

READER = "page-layout-reader@example.com"
NO_ACCESS = "page-layout-no-access@example.com"
LAYOUT = {
	"order": {"tabs": ["notes", "activity"], "panelSections": []},
	"tabs": {"comments": {"hidden": False}, "emails": {"hidden": True}},
	"panelSections": {"people": {"sticky": False}, "contacts_section": {"collapsed": True, "hidden": None}},
	"quickActions": {"email": {"hidden": False}},
}
KEPT = {
	"order": {"tabs": ["notes", "activity"]},
	"tabs": {"comments": {"hidden": False}, "emails": {"hidden": True}},
	"panelSections": {"people": {"sticky": False}, "contacts_section": {"collapsed": True}},
	"quickActions": {"email": {"hidden": False}},
}


class TestPageLayoutApiRules(AgentApiRules, IntegrationTestCase):
	api_module = page_layout
	methods = frozenset({"get_my_page_layout", "save_my_page_layout", "reset_my_page_layout"})
	reads = frozenset({"get_my_page_layout"})

	def test_the_read_does_not_write(self):
		writes = frappe.db.transaction_writes
		page_layout.get_my_page_layout("CRM Deal")
		self.assertEqual(frappe.db.transaction_writes, writes)


class TestMyPageLayout(IntegrationTestCase):
	def setUp(self):
		create_test_user_with_role(READER, "CRM Deal")

	def tearDown(self):
		for user in (READER, "Administrator"):
			with self.set_user(user):
				page_layout.reset_my_page_layout("CRM Deal")

	def test_a_reader_saves_gets_and_resets_their_own_layout(self):
		with self.set_user(READER):
			self.assertEqual(page_layout.get_my_page_layout("CRM Deal"), {})
			self.assertEqual(page_layout.save_my_page_layout("CRM Deal", LAYOUT), KEPT)
			self.assertEqual(page_layout.get_my_page_layout("CRM Deal"), KEPT)
		with self.set_user("Administrator"):
			# one user's layout is theirs only
			self.assertEqual(page_layout.get_my_page_layout("CRM Deal"), {})
		with self.set_user(READER):
			self.assertEqual(page_layout.reset_my_page_layout("CRM Deal"), KEPT)
			self.assertEqual(page_layout.get_my_page_layout("CRM Deal"), {})

	def test_an_empty_layout_removes_it(self):
		page_layout.save_my_page_layout("CRM Deal", KEPT)
		self.assertEqual(page_layout.save_my_page_layout("CRM Deal", {"tabs": {}}), {})
		self.assertEqual(page_layout.get_my_page_layout("CRM Deal"), {})

	def test_refuses_keys_names_and_values_the_page_does_not_take(self):
		for layout in (
			{"fields": {"status": {"hidden": True}}},
			{"order": {"header": ["convert"]}},
			{"order": {"tabs": "notes"}},
			{"panelSections": {"people": {"label": "Mine"}}},
			{"tabs": {"notes": {"label": True}}},
			{"tabs": {"notes": {"label": "x" * 61}}},
			{"quickActions": {"call": {"icon": "phone"}}},
			{"quickActions": {"call": {"icon": "lucide-Phone"}}},
			{"quickActions": {"email": {"collapsed": True}}},
			{"panelSections": {"people": {"sticky": "yes"}}},
			{"tabs": {"x" * 200: {"hidden": True}}},
			{"order": {"tabs": [f"tab_{i}" for i in range(201)]}},
		):
			self.assertRaises(frappe.ValidationError, page_layout.save_my_page_layout, "CRM Deal", layout)

	def test_keeps_a_users_names_and_icons_and_reset_clears_them(self):
		layout = {
			"tabs": {"notes": {"label": "  Meeting notes ", "icon": "lucide-notebook"}},
			"quickActions": {"call": {"label": "Ring", "icon": "lucide-rocket", "hidden": False}},
		}
		kept = {
			"tabs": {"notes": {"label": "Meeting notes", "icon": "lucide-notebook"}},
			"quickActions": {"call": {"label": "Ring", "icon": "lucide-rocket", "hidden": False}},
		}
		with self.set_user(READER):
			self.assertEqual(page_layout.save_my_page_layout("CRM Deal", layout), kept)
			self.assertEqual(page_layout.get_my_page_layout("CRM Deal"), kept)
			page_layout.reset_my_page_layout("CRM Deal")
			self.assertEqual(page_layout.get_my_page_layout("CRM Deal"), {})

	def test_an_empty_name_or_icon_falls_back_to_the_teams(self):
		layout = {"tabs": {"notes": {"label": " ", "icon": ""}, "emails": {"label": None, "hidden": True}}}
		with self.set_user(READER):
			self.assertEqual(
				page_layout.save_my_page_layout("CRM Deal", layout), {"tabs": {"emails": {"hidden": True}}}
			)

	def test_needs_read_on_the_doctype_and_a_record_page(self):
		if not frappe.db.exists("User", NO_ACCESS):
			frappe.get_doc(
				{"doctype": "User", "email": NO_ACCESS, "first_name": "No access", "send_welcome_email": 0}
			).insert(ignore_permissions=True)
		with self.set_user(NO_ACCESS):
			self.assertRaises(frappe.PermissionError, page_layout.get_my_page_layout, "CRM Deal")
			self.assertRaises(frappe.PermissionError, page_layout.save_my_page_layout, "CRM Deal", KEPT)
		self.assertRaises(frappe.DoesNotExistError, page_layout.get_my_page_layout, "Deal")
