# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import frappe
from frappe.tests import IntegrationTestCase
from twilio.base.exceptions import TwilioRestException

from crm.fcrm.doctype.crm_service_level_agreement.test_crm_service_level_agreement import (
	create_test_sla_with_priorities,
)
from crm.integrations.twilio.api import update_call_status_info
from crm.integrations.twilio.twilio_handler import Twilio
from crm.tests.test_sla_call_response import (
	AGENT_NUMBER,
	ANSWERED_AT,
	LEAD_NUMBER,
	first_responded_on,
	make_lead,
)

SLA_JOB = "crm.integrations.twilio.sla.record_child_call_response"
PARENT_SID = "CA_parent_sla_test"
CHILD_SID = "CA_child_sla_test"
LEAD_E164 = "+919876543210"
# ANSWERED_AT (10:30 Asia/Kolkata) in UTC
ANSWERED_AT_UTC = datetime(2024, 1, 1, 5, 0, 0, tzinfo=UTC)


class TestTwilioSLA(IntegrationTestCase):
	def setUp(self):
		frappe.db.set_single_value("System Settings", "country", "India")
		frappe.db.set_single_value("System Settings", "time_zone", "Asia/Kolkata")
		frappe.db.set_single_value("FCRM Settings", "sla_min_call_seconds", 30)
		sla = create_test_sla_with_priorities(sla_name="Twilio Call Lead SLA")
		self.lead = make_lead(sla, LEAD_NUMBER)
		self.sla_jobs = []
		self.child = child_call()
		self.client = MagicMock()
		self.client.calls.side_effect = lambda sid: self.child_api if sid == CHILD_SID else MagicMock()
		self.child_api = MagicMock()
		self.child_api.fetch.side_effect = lambda: self.child

		for target in (
			patch("crm.integrations.twilio.api.validate_twilio_request"),
			patch("crm.integrations.twilio.api.update_call_log", return_value=True),
			patch.object(Twilio, "get_twilio_client", return_value=self.client),
			patch("frappe.enqueue", side_effect=self.run_sla_job_inline),
			patch("time.sleep"),
		):
			target.start()
			self.addCleanup(target.stop)

	def tearDown(self):
		frappe.db.rollback()

	def run_sla_job_inline(self, method, **kwargs):
		if method == SLA_JOB:
			self.sla_jobs.append(kwargs)
			frappe.get_attr(method)(call_sid=kwargs["call_sid"])

	def test_credits_from_the_fetched_call_not_the_body(self):
		make_call_log(self.lead)

		callback(To=AGENT_NUMBER, CallDuration="2")

		self.client.calls.assert_any_call(CHILD_SID)
		self.assertEqual(first_responded_on(self.lead), ANSWERED_AT)

	def test_short_fetched_call_is_not_credited_whatever_the_body_says(self):
		make_call_log(self.lead)
		self.child.duration = "5"

		callback(CallDuration="300")

		self.assertIsNone(first_responded_on(self.lead))

	def test_fetched_call_must_belong_to_the_call_log(self):
		make_call_log(self.lead)
		self.child.parent_call_sid = "CA_someone_else"

		callback()

		self.assertIsNone(first_responded_on(self.lead))

	def test_only_outgoing_twilio_call_logs_count(self):
		for overrides in ({"type": "Incoming"}, {"telephony_medium": "Manual"}):
			make_call_log(self.lead, **overrides)

			callback()

			self.assertIsNone(first_responded_on(self.lead), overrides)
			frappe.delete_doc("CRM Call Log", PARENT_SID, force=True)

	def test_non_completed_callback_enqueues_nothing(self):
		make_call_log(self.lead)

		for status in ("initiated", "ringing", "in-progress", "busy", "no-answer"):
			callback(CallStatus=status)

		self.assertEqual(self.sla_jobs, [])
		self.child_api.fetch.assert_not_called()

	def test_api_error_is_retried_then_logged(self):
		make_call_log(self.lead)
		self.child_api.fetch.side_effect = TwilioRestException(500, "uri")

		with patch("frappe.log_error") as log_error:
			callback()

		self.assertEqual(self.child_api.fetch.call_count, 4)
		log_error.assert_called_once()
		self.assertIsNone(first_responded_on(self.lead))

	def test_job_is_deduplicated_per_child_call(self):
		make_call_log(self.lead)

		callback()

		[kwargs] = self.sla_jobs
		self.assertTrue(kwargs["deduplicate"])
		self.assertIn(CHILD_SID, kwargs["job_id"])
		# The webhook may still fail and roll back after queueing, which would drop an after-commit job.
		self.assertFalse(kwargs["enqueue_after_commit"])


def callback(**overrides):
	body = {
		"AccountSid": "AC_test",
		"ParentCallSid": PARENT_SID,
		"CallSid": CHILD_SID,
		"CallStatus": "completed",
		"CallDuration": "45",
		"From": AGENT_NUMBER,
		"To": LEAD_E164,
		**overrides,
	}
	update_call_status_info(**body)


def child_call():
	return SimpleNamespace(
		status="completed",
		duration="45",
		to=LEAD_E164,
		start_time=ANSWERED_AT_UTC,
		parent_call_sid=PARENT_SID,
		direction="outbound-dial",
	)


def make_call_log(lead, **overrides):
	return frappe.get_doc(
		{
			"doctype": "CRM Call Log",
			"id": PARENT_SID,
			"type": "Outgoing",
			"status": "Completed",
			"from": AGENT_NUMBER,
			"to": LEAD_NUMBER,
			"telephony_medium": "Twilio",
			"links": [{"link_doctype": lead.doctype, "link_name": lead.name}],
			**overrides,
		}
	).insert(ignore_permissions=True)
