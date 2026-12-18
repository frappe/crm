# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

import frappe
from frappe.client import get, set_value
from frappe.permissions import add_permission, update_permission_property
from frappe.tests import IntegrationTestCase

from crm.api.whatsapp import SALES_ROLE_ACCESS, add_roles, installed
from crm.patches.v1_0.update_whatsapp_sales_role_access import RAISED
from crm.patches.v1_0.update_whatsapp_sales_role_access import execute as update_sales_role_access
from crm.tests import load_crm_user_test_records, requires_whatsapp

SALES_USER = "crm.user1@example.com"
SALES_MANAGER = "crm.manager@example.com"
FULL = ("read", "write", "create", "delete")
CHANGES = ("write", "create", "delete")


@requires_whatsapp
class TestWhatsAppSalesRoleAccess(IntegrationTestCase):
	"""The access sales roles have on the whatsapp app's DocTypes once a site migrates."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		cls.addClassCleanup(drop_permission_cache)
		if "whatsapp" not in frappe.get_installed_apps():
			return
		load_crm_user_test_records()
		update_sales_role_access()
		add_roles()

	def setUp(self):
		self.addCleanup(frappe.set_user, "Administrator")

	def test_sales_user_cannot_read_or_change_settings(self):
		frappe.set_user(SALES_USER)
		self.assertFalse(frappe.has_permission("WA Settings", "read"))
		self.assertFalse(frappe.has_permission("WA Settings", "write"))
		with self.assertRaises(frappe.PermissionError):
			get("WA Settings", "WA Settings")
		with self.assertRaises(frappe.PermissionError):
			set_value("WA Settings", "WA Settings", "whatsapp_api_url", "https://example.com")

	def test_sales_manager_reads_and_changes_settings(self):
		frappe.set_user(SALES_MANAGER)
		self.assertEqual(get("WA Settings", "WA Settings")["doctype"], "WA Settings")
		self.assertTrue(frappe.has_permission("WA Settings", "write"))

	def test_sales_user_reads_profiles_and_accounts_but_cannot_change_them(self):
		frappe.set_user(SALES_USER)
		for doctype in ("WA Profile", "WA Account"):
			self.assertTrue(frappe.has_permission(doctype, "read"), doctype)
			for ptype in CHANGES:
				self.assertFalse(frappe.has_permission(doctype, ptype), (doctype, ptype))

	def test_sales_manager_manages_every_whatsapp_doctype(self):
		frappe.set_user(SALES_MANAGER)
		for doctype in installed(list(SALES_ROLE_ACCESS)):
			for ptype in FULL:
				self.assertTrue(frappe.has_permission(doctype, ptype), (doctype, ptype))

	def test_sales_user_manages_templates(self):
		frappe.set_user(SALES_USER)
		for ptype in FULL:
			self.assertTrue(frappe.has_permission("WA Template", ptype), ptype)

	def test_sales_user_creates_and_edits_flows_but_cannot_delete_them(self):
		if not installed(["WA Flow"]):
			self.skipTest("This whatsapp release has no WA Flow")
		frappe.set_user(SALES_USER)
		for ptype in ("read", "write", "create"):
			self.assertTrue(frappe.has_permission("WA Flow", ptype), ptype)
		self.assertFalse(frappe.has_permission("WA Flow", "delete"))

	def test_every_migrate_removes_a_sales_user_settings_row(self):
		set_access("WA Settings", "Sales User", CHANGES, 1)

		add_roles()

		self.assertFalse(frappe.db.exists("Custom DocPerm", {"parent": "WA Settings", "role": "Sales User"}))

	def test_sales_user_can_still_pick_templates_and_send_messages(self):
		from whatsapp.whatsapp.doctype.wa_template.wa_template import get_sendable_templates

		frappe.set_user(SALES_USER)
		self.assertIsInstance(get_sendable_templates("CRM Lead"), list)
		for ptype in ("read", "write", "create"):
			self.assertTrue(frappe.has_permission("WA Message", ptype), ptype)


@requires_whatsapp
class TestUpdateWhatsAppSalesRoleAccessPatch(IntegrationTestCase):
	"""Sites keep the rows earlier releases created, since add_roles skips a role that has one."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		cls.addClassCleanup(drop_permission_cache)

	def test_patch_brings_earlier_rows_to_the_new_access(self):
		for doctype in ("WA Settings", "WA Profile"):
			set_access(doctype, "Sales User", CHANGES, 1)
		set_access("WA Settings", "Sales Manager", CHANGES, 1)
		for doctype, role in RAISED:
			set_access(doctype, role, CHANGES, 0)

		# Running it again must not change the result.
		update_sales_role_access()
		update_sales_role_access()

		self.assertFalse(frappe.db.exists("Custom DocPerm", {"parent": "WA Settings", "role": "Sales User"}))
		self.assertEqual(rights_of("WA Profile", "Sales User"), {**dict.fromkeys(FULL, 0), "read": 1})
		self.assertEqual(rights_of("WA Settings", "Sales Manager"), dict.fromkeys(FULL, 1))
		self.assertEqual(rights_of("WA Account", "Sales Manager"), dict.fromkeys(FULL, 1))
		self.assertEqual(rights_of("WA Flow", "Sales Manager"), dict.fromkeys(FULL, 1))
		self.assertEqual(rights_of("WA Flow", "Sales User"), {**dict.fromkeys(FULL, 1), "delete": 0})


def set_access(doctype, role, ptypes, value):
	if not frappe.db.exists("Custom DocPerm", {"parent": doctype, "role": role}):
		add_permission(doctype, role, 0, "read")
	for ptype in ptypes:
		update_permission_property(doctype, role, 0, ptype, value)


def rights_of(doctype, role):
	return frappe.db.get_value("Custom DocPerm", {"parent": doctype, "role": role}, list(FULL), as_dict=True)


def drop_permission_cache():
	# Runs before the class rollback; roll back first so the cached permissions match the database.
	frappe.db.rollback()
	for doctype in SALES_ROLE_ACCESS:
		frappe.clear_cache(doctype=doctype)
