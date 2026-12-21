from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import now_datetime

from crm.api import setup
from crm.api.setup import entry, progress, status
from crm.api.setup.progress import SetupProgress
from crm.tests.test_form_api import make_form
from crm.tests.test_home import make_user
from crm.tests.test_inbox_unmatched import make_email_account
from crm.tests.test_setup_api import make_flow_session

LATE_ADMIN = "setup-left.admin@example.com"
SELLER = "setup-left.seller@example.com"
ANSWERED = {"website": "done", "channels": "done", "email": "done", "form": "done", "import": "off"}


def set_settings(**values):
	frappe.db.set_single_value("FCRM Settings", values)


def set_steps(steps, **values):
	set_settings(setup_steps=frappe.as_json(steps, indent=None), **values)


class TestStepsLeft(IntegrationTestCase):
	"""Home's setup line and Ready's "Still to do" list read `setup_left`."""

	def setUp(self):
		set_settings(setup_completed=0, setup_started_on=now_datetime(), setup_mode="flow")
		# the site's own records decide these in the tests that make them
		self.enterContext(
			patch.dict(progress.DONE_ELSEWHERE, {key: lambda: False for key in progress.DONE_ELSEWHERE})
		)

	def test_pending_setup_counts_each_unanswered_step_once(self):
		set_steps({})
		self.assertEqual(SetupProgress().left, ["website", "channels", "team", "owners"])
		set_steps({"website": "done", "channels": "done", "email": "off", "import": "off"})
		self.assertEqual(SetupProgress().left, ["form", "team", "owners"])

	def test_put_off_steps_are_left_and_answers_are_not(self):
		steps = {**ANSWERED, "website": "skipped", "email": "skipped", "form": "skipped"}
		set_steps({**steps, "import": "skipped", "team": "skipped", "owners": "done"}, setup_completed=1)
		self.assertEqual(SetupProgress().left, ["email", "form", "team"])

	def test_channels_not_picked_are_not_left(self):
		set_steps({**ANSWERED, "email": "off", "form": "off", "team": "done", "owners": "done"})
		self.assertEqual(SetupProgress().left, [])

	def test_deal_stages_are_a_next_step_not_a_to_do(self):
		set_steps({**ANSWERED, "email": "off", "form": "off", "team": "done", "owners": "done"})
		# setup still pending and the pipeline never opened
		self.assertEqual(SetupProgress().left, [])

	def test_progress_results_carry_the_list(self):
		with patch("crm.api.setup.progress.capture"):
			state = setup.set_step("email", "off")
		self.assertIn("setup_left", state)
		self.assertEqual(SetupProgress().steps["email"], "off")


class TestDoneElsewhere(IntegrationTestCase):
	"""A put-off step drops out once its records exist, made in Settings or anywhere."""

	def test_an_incoming_inbox_does_the_email_step(self):
		account = make_email_account()
		frappe.db.set_value("Email Account", account, "enable_incoming", 1)
		self.assertTrue(progress.has_inbox())

	def test_a_published_form_does_the_form_step(self):
		form = make_form("setup-left-form")
		frappe.db.set_value("Web Form", form, "crm_published", 1)
		self.assertTrue(progress.has_web_form())

	def test_a_second_user_does_the_team_step(self):
		make_user(SELLER, "Sales User")
		self.assertTrue(progress.has_team())

	def test_steps_stay_left_without_their_records(self):
		with patch.object(frappe.db, "exists", return_value=None):
			self.assertFalse(progress.has_inbox())
			self.assertFalse(progress.has_web_form())

	def test_a_pending_invitation_does_the_team_step(self):
		with patch.object(frappe.db, "exists", return_value="invitation"):
			self.assertTrue(progress.has_team())


class TestSetupChatAfterCompletion(IntegrationTestCase):
	def setUp(self):
		set_steps({**ANSWERED, "team": "skipped", "owners": "done"}, setup_completed=1, setup_mode="flow")
		set_settings(setup_started_on=now_datetime())
		self.first_admin = make_user("setup-left.first-admin@example.com", "System Manager")
		self.enterContext(patch.object(entry, "is_flow_available", return_value=True))
		self.enterContext(patch.dict(progress.DONE_ELSEWHERE, {"team": lambda: False}))
		self.capture = self.enterContext(patch("crm.api.setup.progress.capture"))

	def tearDown(self):
		frappe.set_user("Administrator")

	def test_an_admin_can_reopen_the_chat_while_steps_are_left(self):
		frappe.set_user(self.first_admin)
		self.assertTrue(entry.is_flow_setup_eligible())
		self.assertEqual(entry.get_flow_setup_left(), ["team"])

	def test_nothing_left_closes_it(self):
		set_steps({**ANSWERED, "team": "done", "owners": "done"})
		frappe.set_user(self.first_admin)
		self.assertFalse(entry.is_flow_setup_eligible())
		self.assertEqual(entry.get_flow_setup_left(), [])

	def test_every_admin_gets_the_line_but_not_on_the_guided_path(self):
		frappe.set_user(make_user(LATE_ADMIN, "System Manager"))
		self.assertEqual(entry.get_flow_setup_left(), ["team"])
		frappe.set_user(self.first_admin)
		set_settings(setup_mode="guided")
		self.assertFalse(entry.is_flow_setup_eligible())
		self.assertEqual(entry.get_flow_setup_left(), [])

	def test_no_line_without_flow(self):
		frappe.set_user(self.first_admin)
		with patch.object(entry, "is_flow_available", return_value=False):
			self.assertEqual(entry.get_flow_setup_left(), [])

	def test_boot_carries_the_steps_left(self):
		from crm.www.crm import get_boot

		frappe.set_user(self.first_admin)
		boot = get_boot()
		self.assertEqual(boot["flow_setup_left"], ["team"])
		# the forced redirect into setup stays for pending setup only
		self.assertFalse(boot["crm_setup_pending"])

	def test_completed_setup_still_refuses_a_new_start_or_the_welcome(self):
		frappe.set_user(self.first_admin)
		self.assertRaises(frappe.ValidationError, setup.start_setup, "flow")
		self.assertRaises(frappe.ValidationError, setup.start_setup, "guided")
		self.assertRaises(frappe.ValidationError, setup.reopen_welcome)
		self.assertEqual(SetupProgress().mode, "flow")

	def test_reopened_chat_keeps_its_new_session(self):
		frappe.set_user(self.first_admin)
		session = make_flow_session()
		state = setup.start_setup("flow", session)
		self.assertEqual((state["setup_flow_session"], state["setup_completed"]), (session, True))
		self.capture.assert_not_called()

	def test_open_your_crm_again_finishes_once(self):
		set_settings(setup_completed=0)
		setup.complete_setup()
		state = setup.complete_setup()
		self.assertTrue(state["setup_completed"])
		self.capture.assert_called_once_with("setup_finished", "crm", properties={"setup_mode": "flow"})

	def test_skip_for_now_ends_setup_on_the_flow_path_with_every_step_left(self):
		set_steps({}, setup_completed=0, setup_mode=None)
		frappe.set_user(self.first_admin)
		state = setup.complete_setup(skip=True)
		every_step = ["website", "channels", "team", "owners"]
		self.assertEqual(state["setup_left"], every_step)
		progress = SetupProgress()
		self.assertEqual((progress.completed, progress.mode), (True, "flow"))
		self.assertEqual(entry.get_flow_setup_state(), (True, every_step))
		self.capture.assert_called_with("setup_skipped", "crm", properties={"setup_mode": "flow"})

	def test_skip_for_now_needs_a_user_who_may_see_the_flow_setup(self):
		set_steps({}, setup_completed=0, setup_mode=None)
		with patch.object(entry, "is_flow_available", return_value=False):
			self.assertRaises(frappe.ValidationError, setup.complete_setup, skip=True)
		self.assertFalse(SetupProgress().completed)

	def test_status_shape_has_the_list(self):
		self.assertEqual(status.get_setup_status()["setup_left"], ["team"])
