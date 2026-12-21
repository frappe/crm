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


class TestDemoDataForSetup(IntegrationTestCase):
	"""Demo data the Flow setup adds on request, on a site whose stages and records may differ."""

	def setUp(self):
		from frappe.cache_manager import clear_defaults_cache

		from crm.demo.data import clear_demo_data

		# a rollback leaves the demo flags of earlier tests in the defaults cache
		clear_defaults_cache("__default")
		clear_demo_data()

	def test_demo_deals_take_the_sites_stages(self):
		from frappe.model.rename_doc import rename_doc

		from crm.demo.data import DEMO_DEALS_KEY, clear_demo_data, create_demo_data

		rename_doc("CRM Deal Status", "Demo/Making", "Demo booked", force=True)
		create_demo_data()

		deals = json.loads(frappe.db.get_default(DEMO_DEALS_KEY))["deals"]
		statuses = set(frappe.get_all("CRM Deal", filters={"name": ["in", deals]}, pluck="status"))
		self.assertIn("Demo booked", statuses)
		self.assertTrue(statuses <= set(frappe.get_all("CRM Deal Status", pluck="name")))
		clear_demo_data()

	def test_stage_map_spreads_the_default_stages_over_the_sites_open_stages(self):
		from unittest.mock import patch

		from crm.demo.deals import DEFAULT_STAGES, get_stage_map

		rows = [
			frappe._dict(name=name, type=kind)
			for name, kind in (
				("New", "Open"),
				("Pitched", "Ongoing"),
				("Closed won", "Won"),
				("Gone", "Lost"),
			)
		]
		with patch("crm.demo.deals.frappe.get_all", return_value=rows):
			stage_map = get_stage_map()

		self.assertEqual(
			[stage_map[stage] for stage in DEFAULT_STAGES], ["New", "New", "Pitched", "Pitched", "Pitched"]
		)
		self.assertEqual((stage_map["Won"], stage_map["Lost"]), ("Closed won", "Gone"))

	def test_stage_map_closes_in_the_last_open_stage_without_won_or_lost(self):
		from unittest.mock import patch

		from crm.demo.deals import get_stage_map

		rows = [frappe._dict(name="New", type="Open"), frappe._dict(name="Pitched", type="Ongoing")]
		with patch("crm.demo.deals.frappe.get_all", return_value=rows):
			stage_map = get_stage_map()

		self.assertEqual((stage_map["Won"], stage_map["Lost"]), ("Pitched", "Pitched"))

	def test_removal_keeps_an_organization_the_site_had(self):
		from crm.demo.data import DEMO_DEALS_KEY, clear_demo_data, create_demo_data

		if not frappe.db.exists("CRM Organization", "Acme Corp"):
			frappe.get_doc({"doctype": "CRM Organization", "organization_name": "Acme Corp"}).insert()
		create_demo_data()
		made = json.loads(frappe.db.get_default(DEMO_DEALS_KEY))["organizations"]
		clear_demo_data()

		self.assertNotIn("Acme Corp", made)
		self.assertTrue(frappe.db.exists("CRM Organization", "Acme Corp"))
		self.assertFalse(any(frappe.db.exists("CRM Organization", name) for name in made))

	def test_failed_run_rolls_back_and_says_so(self):
		from unittest.mock import patch

		from crm.demo import data

		with (
			patch("crm.demo.leads.create_demo_leads", side_effect=frappe.ValidationError("broken")),
			patch.object(data.frappe.db, "rollback") as rollback,
			patch.object(data.frappe.db, "commit"),
			patch.object(data.frappe, "publish_realtime") as publish,
			self.assertRaises(frappe.ValidationError),
		):
			data.create_demo_data_in_background()

		rollback.assert_called_once()
		publish.assert_any_call("crm_demo_data_failed", user=frappe.session.user)
		with patch.object(data, "is_job_enqueued", return_value=False):
			self.assertEqual(data.get_demo_data_state(), "failed")

	def test_add_clears_the_discarded_and_failed_flags(self):
		from unittest.mock import patch

		from crm.demo import data

		frappe.db.set_default(data.DEMO_DISCARDED_KEY, "1")
		frappe.db.set_default(data.DEMO_FAILED_KEY, "1")
		with patch.object(data.frappe, "enqueue") as enqueue:
			data.add_demo_data()

		enqueue.assert_called_once()
		self.assertIsNone(frappe.db.get_default(data.DEMO_DISCARDED_KEY))
		self.assertIsNone(frappe.db.get_default(data.DEMO_FAILED_KEY))
		with patch.object(data, "is_job_enqueued", return_value=True):
			self.assertEqual(data.get_demo_data_state(), "creating")

	def test_sample_automations_are_disabled_and_cleared(self):
		from crm.demo.data import DEMO_AUTOMATIONS_KEY, clear_demo_data, create_demo_data

		if not frappe.db.exists("DocType", "Automation Flow"):
			self.skipTest("the automation engine is not installed")

		clear_demo_data()
		create_demo_data()
		names = json.loads(frappe.db.get_default(DEMO_AUTOMATIONS_KEY))
		self.assertEqual(len(names), 3)
		for name in names:
			flow = frappe.get_doc("Automation Flow", name)
			self.assertFalse(flow.enabled)
			action_types = {row.action_type for row in flow.actions if row.action_type}
			self.assertFalse(action_types & {"SendCRMEmail", "SendEmailToRecord", "SendNotification"})

		clear_demo_data()
		self.assertFalse(frappe.db.exists("Automation Flow", {"name": ["in", names]}))
		self.assertIsNone(frappe.db.get_default(DEMO_AUTOMATIONS_KEY))
