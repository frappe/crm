# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

import copy
from unittest.mock import MagicMock, patch

import frappe
import requests
from frappe.tests import IntegrationTestCase
from frappe.utils.password import get_decrypted_password, remove_encrypted_password, set_encrypted_password

from crm.fcrm.doctype.crm_service_level_agreement.test_crm_service_level_agreement import (
	create_test_sla_with_priorities,
)
from crm.integrations.exotel.handler import handle_request
from crm.patches.v1_0.encrypt_exotel_webhook_verify_token import execute as encrypt_token_patch
from crm.tests.test_sla_call_response import (
	AGENT_NUMBER,
	ANSWERED_AT,
	LEAD_NUMBER,
	first_responded_on,
	make_lead,
)

SLA_JOB = "crm.integrations.exotel.sla.record_exotel_call_response"
CALL_SID = "exotel_sla_test_sid"
LEAD_E164 = "+919876543210"
TOKEN = "exotel-sla-test-token"

# Assumed shape of GET Calls/{sid}.json?details=true, not yet checked against a live account.
EXOTEL_CALL = {
	"Call": {
		"Sid": CALL_SID,
		"From": AGENT_NUMBER,
		"To": LEAD_E164,
		"Status": "completed",
		"StartTime": "2024-01-01 10:29:40",
		"EndTime": "2024-01-01 10:30:45",
		"Duration": "65",
		"Direction": "outbound-api",
		"RecordingUrl": "https://recordings.exotel.com/test.mp3",
		"Details": {
			"ConversationDuration": 45,
			"Leg1Status": "completed",
			"Leg2Status": "completed",
			"Legs": [
				{"Leg": {"Id": 1, "OnCallDuration": 65}},
				{"Leg": {"Id": 2, "OnCallDuration": 45}},
			],
		},
	}
}


class TestExotelSLA(IntegrationTestCase):
	def setUp(self):
		frappe.db.set_single_value("System Settings", "country", "India")
		frappe.db.set_single_value("FCRM Settings", "sla_min_call_seconds", 30)
		frappe.db.set_single_value("CRM Exotel Settings", "enabled", 1)
		frappe.db.set_single_value("CRM Exotel Settings", "subdomain", "api.exotel.com")
		store_token(TOKEN)
		set_encrypted_password("CRM Exotel Settings", "CRM Exotel Settings", "api-token", "api_token")
		sla = create_test_sla_with_priorities(sla_name="Exotel Call Lead SLA")
		self.lead = make_lead(sla, LEAD_NUMBER)
		self.sla_jobs = []
		self.api_call = copy.deepcopy(EXOTEL_CALL)
		self.get = MagicMock(side_effect=lambda *args, **kwargs: api_response(self.api_call))

		for target in (
			patch("crm.integrations.exotel.sla.requests.get", self.get),
			patch("frappe.enqueue", side_effect=self.run_sla_job_inline),
			patch("frappe.publish_realtime"),
			patch.object(frappe.db, "commit"),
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

	@property
	def details(self):
		return self.api_call["Call"]["Details"]

	def test_credits_from_the_fetched_call_at_the_answer_moment(self):
		make_call_log(self.lead)

		callback()

		self.assertIn(f"Calls/{CALL_SID}.json?details=true", self.get.call_args.args[0])
		self.assertEqual(first_responded_on(self.lead), ANSWERED_AT)

	def test_forged_body_is_ignored(self):
		make_call_log(self.lead)
		self.details["ConversationDuration"] = 0

		callback(ConversationDuration="300", DialCallDuration="300")

		self.assertIsNone(first_responded_on(self.lead))

	def test_talk_time_falls_back_to_the_customer_leg(self):
		make_call_log(self.lead)
		del self.details["ConversationDuration"]

		callback()

		self.assertEqual(first_responded_on(self.lead), ANSWERED_AT)

	def test_call_without_talk_time_is_logged_not_credited(self):
		make_call_log(self.lead)
		del self.details["ConversationDuration"]
		del self.details["Legs"]

		with patch("frappe.log_error") as log_error:
			callback()

		log_error.assert_called_once()
		self.assertIsNone(first_responded_on(self.lead))

	def test_unanswered_customer_leg_is_not_credited(self):
		make_call_log(self.lead)
		self.details["Leg2Status"] = "no-answer"

		callback()

		self.assertIsNone(first_responded_on(self.lead))

	def test_fetched_number_must_match_the_call_log(self):
		make_call_log(self.lead)
		self.api_call["Call"]["To"] = "+919999999999"

		callback()

		self.assertIsNone(first_responded_on(self.lead))

	def test_only_outgoing_exotel_call_logs_count(self):
		for overrides in (
			{"type": "Incoming"},
			{"telephony_medium": "Manual"},
			{"telephony_medium": "Twilio"},
		):
			make_call_log(self.lead, **overrides)

			callback()

			self.assertIsNone(first_responded_on(self.lead), overrides)
			frappe.delete_doc("CRM Call Log", CALL_SID, force=True)

	def test_non_final_status_enqueues_nothing(self):
		make_call_log(self.lead)

		for status in ("ringing", "in-progress", "busy", "no-answer", "failed"):
			callback(Status=status)

		self.assertEqual(self.sla_jobs, [])
		self.get.assert_not_called()

	def test_api_error_is_retried_then_logged(self):
		make_call_log(self.lead)
		self.get.side_effect = requests.ConnectionError

		with patch("frappe.log_error") as log_error:
			callback()

		self.assertEqual(self.get.call_count, 4)
		log_error.assert_called_once()
		self.assertIsNone(first_responded_on(self.lead))

	def test_job_is_deduplicated_per_call(self):
		make_call_log(self.lead)

		callback()

		[kwargs] = self.sla_jobs
		self.assertTrue(kwargs["deduplicate"])
		self.assertIn(CALL_SID, kwargs["job_id"])
		self.assertTrue(kwargs["enqueue_after_commit"])


class TestExotelWebhookToken(IntegrationTestCase):
	def setUp(self):
		frappe.db.set_single_value("CRM Exotel Settings", "enabled", 0)

	def tearDown(self):
		frappe.db.rollback()

	def test_wrong_or_missing_key_is_rejected(self):
		store_token(TOKEN)
		for args in ({"key": "wrong"}, {"key": ""}, {}):
			with self.assertRaises(frappe.PermissionError, msg=args):
				call_handler(args)

	def test_missing_token_rejects_every_key(self):
		store_token(None)
		with self.assertRaises(frappe.PermissionError):
			call_handler({"key": ""})

	def test_right_key_is_accepted(self):
		store_token(TOKEN)
		call_handler({"key": TOKEN})

	def test_patch_encrypts_an_existing_plain_token(self):
		store_token(None)
		frappe.db.set_single_value("CRM Exotel Settings", "webhook_verify_token", TOKEN)

		encrypt_token_patch()

		stored = frappe.db.get_single_value("CRM Exotel Settings", "webhook_verify_token")
		self.assertEqual(set(stored), {"*"})
		self.assertEqual(
			get_decrypted_password("CRM Exotel Settings", "CRM Exotel Settings", "webhook_verify_token"),
			TOKEN,
		)
		call_handler({"key": TOKEN})


def store_token(token):
	doctype = "CRM Exotel Settings"
	remove_encrypted_password(doctype, doctype, "webhook_verify_token")
	frappe.db.set_single_value(doctype, "webhook_verify_token", "*" * len(token) if token else None)
	if token:
		set_encrypted_password(doctype, doctype, token, "webhook_verify_token")


def call_handler(args, **body):
	request = frappe._dict(args=args, headers={})
	with patch.object(frappe.local, "request", request, create=True):
		handle_request(**body)


def callback(**overrides):
	body = {
		"CallSid": CALL_SID,
		"Status": "completed",
		"Direction": "outbound-api",
		"From": AGENT_NUMBER,
		"To": LEAD_E164,
		"ConversationDuration": "45",
		"StartTime": "2024-01-01 10:29:40",
		"EndTime": "2024-01-01 10:30:45",
		**overrides,
	}
	call_handler({"key": TOKEN}, **body)


def api_response(payload):
	response = MagicMock()
	response.json.return_value = payload
	return response


def make_call_log(lead, **overrides):
	return frappe.get_doc(
		{
			"doctype": "CRM Call Log",
			"id": CALL_SID,
			"type": "Outgoing",
			"status": "Ringing",
			"from": AGENT_NUMBER,
			"to": LEAD_NUMBER,
			"telephony_medium": "Exotel",
			"links": [{"link_doctype": lead.doctype, "link_name": lead.name}],
			**overrides,
		}
	).insert(ignore_permissions=True)
