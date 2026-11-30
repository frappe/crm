# Copyright (c) 2024, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

import frappe
from frappe.tests.utils import FrappeTestCase

from crm.api.notifications import get_notifications, get_unread_count, mark_all_as_read, mark_as_read
from crm.fcrm.doctype.crm_notification.crm_notification import has_permission

SYSTEM_MANAGER = "crm.admin@example.com"  # System Manager from crm/tests/test_records.json
USER1 = "crm.user1@example.com"
USER2 = "crm.user2@example.com"


class TestCRMNotificationPermission(FrappeTestCase):
	def tearDown(self):
		frappe.db.rollback()

	def test_system_manager_can_create(self):
		self.assertTrue(has_permission(make_notification(USER1), "create", SYSTEM_MANAGER))

	def test_administrator_can_create(self):
		self.assertTrue(has_permission(make_notification(USER1), "create", "Administrator"))

	def test_regular_user_cannot_create(self):
		self.assertFalse(has_permission(make_notification(USER1), "create", USER1))

	def test_regular_user_cannot_create_notification_without_to_user(self):
		self.assertFalse(has_permission(make_notification(None), "create", USER1))

	def test_recipient_can_read_own_notification(self):
		self.assertTrue(has_permission(make_notification(USER1), "read", USER1))

	def test_user_cannot_read_others_notification(self):
		self.assertFalse(has_permission(make_notification(USER2), "read", USER1))

	def test_notification_without_to_user_is_readable(self):
		self.assertTrue(has_permission(make_notification(None), "read", USER1))


class TestNotificationAPI(FrappeTestCase):
	def setUp(self):
		# Clean notifications for our test users before each test
		frappe.db.delete("CRM Notification", {"to_user": ["in", [USER1, USER2]]})
		frappe.db.commit()

	def tearDown(self):
		frappe.db.rollback()

	def test_get_notifications_returns_name_and_scoped_to_user(self):
		n1 = create_notification(USER1, read=0)
		n2 = create_notification(USER2, read=0)

		frappe.set_user(USER1)
		res = get_notifications()

		self.assertEqual(len(res), 1)
		self.assertEqual(res[0]["name"], n1.name)
		self.assertEqual(res[0]["to_user"], USER1)
		self.assertFalse(res[0]["read"])

	def test_mark_all_as_read(self):
		n1 = create_notification(USER1, read=0)
		n2 = create_notification(USER1, read=0)
		n_other = create_notification(USER2, read=0)

		frappe.set_user(USER1)
		self.assertEqual(get_unread_count(), 2)

		mark_all_as_read()

		self.assertEqual(get_unread_count(), 0)
		self.assertEqual(frappe.db.get_value("CRM Notification", n1.name, "read"), 1)
		self.assertEqual(frappe.db.get_value("CRM Notification", n2.name, "read"), 1)

		# USER2 notifications remain untouched
		self.assertEqual(frappe.db.get_value("CRM Notification", n_other.name, "read"), 0)

	def test_mark_single_notification_as_read(self):
		n1 = create_notification(USER1, read=0)
		n2 = create_notification(USER1, read=0)

		frappe.set_user(USER1)
		mark_as_read(notification_name=n1.name)

		self.assertEqual(frappe.db.get_value("CRM Notification", n1.name, "read"), 1)
		self.assertEqual(frappe.db.get_value("CRM Notification", n2.name, "read"), 0)
		self.assertEqual(get_unread_count(), 1)

	def test_user_cannot_mark_other_user_notification_as_read(self):
		n_other = create_notification(USER2, read=0)

		frappe.set_user(USER1)
		mark_as_read(notification_name=n_other.name)

		# Notification belonging to USER2 must still be unread
		self.assertEqual(frappe.db.get_value("CRM Notification", n_other.name, "read"), 0)

	def test_read_notifications_remain_stored_in_database(self):
		n1 = create_notification(USER1, read=0)

		frappe.set_user(USER1)
		mark_all_as_read()

		# Notification record is not deleted
		self.assertTrue(frappe.db.exists("CRM Notification", n1.name))
		self.assertEqual(frappe.db.get_value("CRM Notification", n1.name, "read"), 1)


def make_notification(to_user):
	doc = frappe.get_doc({"doctype": "CRM Notification", "to_user": to_user, "type": "Mention"})
	doc.flags.ignore_mandatory = True
	return doc


def create_notification(to_user, read=0):
	doc = frappe.get_doc(
		{
			"doctype": "CRM Notification",
			"to_user": to_user,
			"from_user": SYSTEM_MANAGER,
			"type": "Mention",
			"notification_text": "Test notification",
			"read": read,
		}
	)
	doc.flags.ignore_mandatory = True
	doc.insert(ignore_permissions=True)
	return doc

