import json
import os

import frappe
from frappe.tests import IntegrationTestCase


class TestDemoData(IntegrationTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		from crm.demo.data import clear_demo_data

		clear_demo_data()

	def _check_demo_records_exist(self, doctype, record_names):
		"""Helper method to check if specific demo records exist"""
		if not record_names:
			return False
		for name in record_names:
			if frappe.db.exists(doctype, name):
				return True
		return False

	def test_demo_users_opted_out_of_morning_digest(self):
		from crm.api.dashboard.digest import is_opted_out
		from crm.demo.data import clear_demo_data, create_demo_data
		from crm.demo.users import DEMO_USER_EMAILS

		clear_demo_data()
		create_demo_data()

		for email in DEMO_USER_EMAILS:
			self.assertTrue(is_opted_out(email))

		clear_demo_data()

	def test_demo_data_lifecycle(self):
		from crm.demo.data import clear_demo_data, create_demo_data
		from crm.demo.users import DEMO_USERS

		DEMO_STATE_KEY = "crm_demo_data_created"
		DEMO_LEADS_KEY = "crm_demo_leads"
		DEMO_NOTES_KEY = "crm_demo_notes"
		DEMO_TASKS_KEY = "crm_demo_tasks"
		DEMO_CALL_LOGS_KEY = "crm_demo_call_logs"
		DEMO_ACTIVITIES_KEY = "crm_demo_activities"
		DEMO_DEALS_KEY = "crm_demo_deals"

		# 1. Before creation: nothing should exist
		for user in DEMO_USERS:
			self.assertFalse(frappe.db.exists("User", user["email"]))

		# Check that demo data defaults are not set
		self.assertIsNone(frappe.db.get_default(DEMO_LEADS_KEY))
		self.assertIsNone(frappe.db.get_default(DEMO_NOTES_KEY))
		self.assertIsNone(frappe.db.get_default(DEMO_TASKS_KEY))
		self.assertIsNone(frappe.db.get_default(DEMO_CALL_LOGS_KEY))
		self.assertIsNone(frappe.db.get_default(DEMO_DEALS_KEY))

		# 2. Create demo data
		create_demo_data()

		# Users
		for user in DEMO_USERS:
			doc = frappe.get_doc("User", user["email"])
			self.assertIsNotNone(doc)
			self.assertEqual(doc.user_image, user["avatar"])
			self.assertTrue(doc.enabled)
			self.assertEqual(doc.first_name, user["first_name"])
			self.assertEqual(doc.last_name, user["last_name"])

		# Leads - check that demo leads were created
		demo_lead_names = json.loads(frappe.db.get_default(DEMO_LEADS_KEY) or "[]")
		self.assertEqual(len(demo_lead_names), 12)
		for lead_name in demo_lead_names:
			lead = frappe.get_doc("CRM Lead", lead_name)
			self.assertTrue(lead.first_name)
			self.assertTrue(lead.organization)

		# Notes, Tasks, Call Logs, Activities, Deals - check that demo data was created
		demo_note_names = json.loads(frappe.db.get_default(DEMO_NOTES_KEY) or "[]")
		demo_task_names = json.loads(frappe.db.get_default(DEMO_TASKS_KEY) or "[]")
		demo_call_log_names = json.loads(frappe.db.get_default(DEMO_CALL_LOGS_KEY) or "[]")
		demo_deal_data = json.loads(frappe.db.get_default(DEMO_DEALS_KEY) or "{}")

		self.assertGreater(len(demo_note_names), 0)
		self.assertGreater(len(demo_task_names), 0)
		self.assertGreater(len(demo_call_log_names), 0)
		if isinstance(demo_deal_data, dict):
			self.assertGreater(len(demo_deal_data.get("deals", [])), 0)

		# Avatars exist
		avatar_dir = os.path.abspath(
			os.path.join(os.path.dirname(__file__), "..", "..", "crm", "public", "images", "demo")
		)
		for user in DEMO_USERS:
			filename = user["avatar"].split("/")[-1]
			path = os.path.join(avatar_dir, filename)
			self.assertTrue(os.path.exists(path), f"Missing avatar: {path}")

		# Site defaults set
		self.assertEqual(frappe.db.get_default(DEMO_STATE_KEY), "1")
		self.assertTrue(frappe.db.get_default(DEMO_LEADS_KEY))
		self.assertTrue(frappe.db.get_default(DEMO_NOTES_KEY))
		self.assertTrue(frappe.db.get_default(DEMO_TASKS_KEY))
		self.assertTrue(frappe.db.get_default(DEMO_CALL_LOGS_KEY))
		self.assertTrue(frappe.db.get_default(DEMO_ACTIVITIES_KEY))
		self.assertTrue(frappe.db.get_default(DEMO_DEALS_KEY))

		# 3. Capture demo record names before clearing
		lead_names = json.loads(frappe.db.get_default(DEMO_LEADS_KEY) or "[]")
		note_names = json.loads(frappe.db.get_default(DEMO_NOTES_KEY) or "[]")
		task_names = json.loads(frappe.db.get_default(DEMO_TASKS_KEY) or "[]")
		call_log_names = json.loads(frappe.db.get_default(DEMO_CALL_LOGS_KEY) or "[]")
		deal_data = json.loads(frappe.db.get_default(DEMO_DEALS_KEY) or "{}")

		# Clear demo data
		clear_demo_data()

		# All demo data should be gone - check using the tracked record names

		# Users should be deleted
		for user in DEMO_USERS:
			self.assertFalse(frappe.db.exists("User", user["email"]))

		# Demo records should not exist
		self.assertFalse(self._check_demo_records_exist("CRM Lead", lead_names))
		self.assertFalse(self._check_demo_records_exist("FCRM Note", note_names))
		self.assertFalse(self._check_demo_records_exist("CRM Task", task_names))
		self.assertFalse(self._check_demo_records_exist("CRM Call Log", call_log_names))
		if isinstance(deal_data, dict) and deal_data.get("deals"):
			self.assertFalse(self._check_demo_records_exist("CRM Deal", deal_data.get("deals", [])))

		# Site defaults cleared
		self.assertIsNone(frappe.db.get_default(DEMO_STATE_KEY))
		self.assertIsNone(frappe.db.get_default(DEMO_LEADS_KEY))
		self.assertIsNone(frappe.db.get_default(DEMO_NOTES_KEY))
		self.assertIsNone(frappe.db.get_default(DEMO_TASKS_KEY))
		self.assertIsNone(frappe.db.get_default(DEMO_CALL_LOGS_KEY))
		self.assertIsNone(frappe.db.get_default(DEMO_ACTIVITIES_KEY))
		self.assertIsNone(frappe.db.get_default(DEMO_DEALS_KEY))

	def test_demo_users_get_no_emails(self):
		from crm.demo.data import clear_demo_data, create_demo_data
		from crm.demo.users import DEMO_USER_EMAILS

		clear_demo_data()
		create_demo_data()

		demo_emails = frappe.get_all(
			"Email Queue Recipient", filters={"recipient": ["in", DEMO_USER_EMAILS]}, pluck="parent"
		)
		self.assertEqual(demo_emails, [])

		clear_demo_data()

	def test_demo_users_are_found_by_email(self):
		from unittest.mock import patch

		from crm.demo import users as demo_users

		# not test_user: delete_demo_users deletes it
		email = f"{frappe.generate_hash()}@example.com"
		user = frappe.new_doc("User", email=email, first_name="Demo", send_welcome_email=0)
		user.flags.random_id = True
		user.insert()

		with (
			patch.object(demo_users, "DEMO_USERS", [{**demo_users.DEMO_USERS[0], "email": email}]),
			patch.object(demo_users, "DEMO_USER_EMAILS", [email]),
		):
			self.assertEqual(demo_users.create_demo_users(), [user.name])
			demo_users.delete_demo_users([email])

		self.assertFalse(frappe.db.exists("User", user.name))

	def test_demo_meeting_participant_is_listed_by_email(self):
		from frappe.core.doctype.user.test_user import test_user

		from crm.demo.home import _participant

		with test_user(roles=["Sales User"], generated_id=True) as user:
			for person in (user.name, user.email):
				self.assertEqual(
					_participant(person),
					{"email": user.email, "reference_doctype": "User", "reference_docname": user.name},
				)

	def test_demo_comment_is_by_the_owners_email(self):
		from frappe.core.doctype.user.test_user import test_user

		from crm.demo.utils import insert_comment

		todo = frappe.get_doc({"doctype": "ToDo", "description": "demo comment"}).insert()
		with test_user(roles=["Sales User"], generated_id=True) as owner:
			comment = insert_comment("ToDo", todo.name, owner.name, "Hello", {}, frappe.utils.now_datetime())

			self.assertEqual(frappe.db.get_value("Comment", comment, "comment_email"), owner.email)

	def test_demo_comment_by_administrator_keeps_the_name(self):
		from crm.demo.utils import insert_comment

		todo = frappe.get_doc({"doctype": "ToDo", "description": "demo comment"}).insert()
		comment = insert_comment("ToDo", todo.name, "Administrator", "Hello", {}, frappe.utils.now_datetime())

		self.assertEqual(frappe.db.get_value("Comment", comment, "comment_email"), "Administrator")

	def test_demo_email_is_from_the_senders_email(self):
		from frappe.core.doctype.user.test_user import test_user

		from crm.demo.utils import insert_communication

		todo = frappe.get_doc({"doctype": "ToDo", "description": "demo email"}).insert()
		with test_user(roles=["Sales User"], generated_id=True) as user:
			# frappe stores Administrator's mail with their email too
			for sender in (user.name, "Administrator"):
				data = {
					"sent_or_received": "Sent",
					"subject": "Hello",
					"content": "Hello",
					"sender": sender,
					"recipients": "lead@example.com",
					"owner": sender,
				}
				comm = insert_communication("ToDo", todo.name, data, {}, frappe.utils.now_datetime())

				self.assertEqual(
					frappe.db.get_value("Communication", comm, ["sender", "recipients"]),
					(frappe.db.get_value("User", sender, "email"), "lead@example.com"),
				)
