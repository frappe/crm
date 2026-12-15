# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe.client import delete, insert, set_value
from frappe.tests import IntegrationTestCase

from crm.fcrm.doctype.crm_view_settings.crm_view_settings import create_or_update_standard_view


def make_user(email, role):
	if not frappe.db.exists("User", email):
		frappe.get_doc(
			{"doctype": "User", "email": email, "first_name": role, "send_welcome_email": 0}
		).insert(ignore_permissions=True)
	frappe.get_doc("User", email).add_roles(role)
	return email


def new_view(user=None, **values):
	return frappe.get_doc(
		{"doctype": "CRM View Settings", "label": "List", "type": "list", "dt": "CRM Lead", "user": user}
		| values
	).insert(ignore_permissions=True)


class TestViewSettingsPermissions(IntegrationTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		cls.manager = make_user("view-manager@perms.test", "Sales Manager")
		cls.sales_user = make_user("view-user@perms.test", "Sales User")
		cls.other_user = make_user("view-other@perms.test", "Sales User")

	def setUp(self):
		self.site_default = new_view(is_standard=1)

	def tearDown(self):
		frappe.set_user("Administrator")

	def test_sales_user_reads_site_default(self):
		frappe.set_user(self.sales_user)
		self.assertTrue(frappe.has_permission("CRM View Settings", "read", self.site_default.name))

	def test_sales_user_cannot_save_site_default(self):
		frappe.set_user(self.sales_user)
		doc = frappe.get_doc("CRM View Settings", self.site_default.name)
		doc.columns = "[]"
		with self.assertRaises(frappe.PermissionError):
			doc.save()

	def test_sales_user_cannot_change_site_default_through_api(self):
		frappe.set_user(self.sales_user)
		with self.assertRaises(frappe.PermissionError):
			set_value("CRM View Settings", self.site_default.name, "columns", "[]")
		with self.assertRaises(frappe.PermissionError):
			delete("CRM View Settings", self.site_default.name)
		with self.assertRaises(frappe.PermissionError):
			insert({"doctype": "CRM View Settings", "dt": "CRM Deal", "type": "list", "is_standard": 1})

	def test_sales_user_cannot_take_over_a_view_by_setting_its_user(self):
		view = new_view(user=self.other_user, is_standard=1)
		frappe.set_user(self.sales_user)
		for name in (self.site_default.name, view.name):
			with self.assertRaises(frappe.PermissionError):
				set_value("CRM View Settings", name, "user", self.sales_user)

	def test_sales_user_cannot_make_own_view_public(self):
		frappe.set_user(self.sales_user)
		view = create_or_update_standard_view({"doctype": "CRM Lead", "type": "list"})
		with self.assertRaises(frappe.PermissionError):
			set_value("CRM View Settings", view.name, "public", 1)
		with self.assertRaises(frappe.PermissionError):
			insert({"doctype": "CRM View Settings", "dt": "CRM Lead", "user": self.sales_user, "public": 1})

	def test_sales_user_cannot_change_another_users_view(self):
		view = new_view(user=self.other_user, is_standard=1)
		frappe.set_user(self.sales_user)
		with self.assertRaises(frappe.PermissionError):
			set_value("CRM View Settings", view.name, "columns", "[]")
		with self.assertRaises(frappe.PermissionError):
			insert({"doctype": "CRM View Settings", "dt": "CRM Lead", "user": self.other_user})

	def test_sales_user_changes_own_view(self):
		frappe.set_user(self.sales_user)
		view = create_or_update_standard_view({"doctype": "CRM Lead", "type": "list"})
		self.assertEqual(view.user, self.sales_user)
		set_value("CRM View Settings", view.name, "columns", "[]")
		delete("CRM View Settings", view.name)
		self.assertFalse(frappe.db.exists("CRM View Settings", view.name))

	def test_sales_manager_changes_site_default_and_others_views(self):
		view = new_view(user=self.sales_user, is_standard=1)
		frappe.set_user(self.manager)
		doc = frappe.get_doc("CRM View Settings", self.site_default.name)
		doc.columns = "[]"
		doc.save()
		set_value("CRM View Settings", view.name, "columns", "[]")
		insert({"doctype": "CRM View Settings", "dt": "CRM Deal", "type": "list", "is_standard": 1})
