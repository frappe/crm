from unittest.mock import patch

import frappe

from crm.fcrm.doctype.crm_view_settings import crm_view_settings as views
from crm.tests import CRMTestCase


class TestKanbanAccess(CRMTestCase):
	def setUp(self):
		self.addCleanup(frappe.set_user, frappe.session.user)
		frappe.set_user("crm.user1@example.com")
		self.view = frappe.get_doc(
			doctype="CRM View Settings",
			dt="CRM Lead",
			label="Test Kanban",
			type="kanban",
			user=frappe.session.user,
			column_field="status",
			kanban_columns="[]",
		).insert()

	def test_another_user_cannot_sync_private_view(self):
		frappe.set_user("crm.user2@example.com")
		with patch.object(views, "sync_default_columns") as sync, self.assertRaises(frappe.PermissionError):
			views.fetch_and_update_kanban_columns(self.view.name)
		sync.assert_not_called()
		self.assertEqual(self.view.reload().kanban_columns, "[]")

	def test_owner_can_sync(self):
		self.assertTrue(frappe.parse_json(views.fetch_and_update_kanban_columns(self.view.name)))
		self.assertEqual(
			list(frappe.allowed_http_methods_for_whitelisted_func[views.fetch_and_update_kanban_columns]),
			["POST"],
		)
