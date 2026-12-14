# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

import json
import time
from unittest.mock import MagicMock, patch

import frappe
import jwt
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from frappe.tests import IntegrationTestCase
from frappe.utils import add_to_date, now_datetime

from crm.api.settings.ui import submit_trial_feedback
from crm.api.trial_feedback import receive_trial_feedback
from crm.integrations import trial_feedback
from crm.integrations.trial_feedback import (
	JWKS_CACHE_KEY,
	OUTBOX_SERVICE,
	SERVICE,
	retry_pending_feedback,
	send_feedback,
)

ISSUER = "https://central.example.test"
AUDIENCE = "https://crm.example.test"
CONF = {
	"trial_feedback_intake": 1,
	"central_issuer": ISSUER,
	"central_jwks_url": f"{ISSUER}/api/method/central.api.jwks.get_jwks",
	"trial_feedback_audience": AUDIENCE,
}
CENTRAL_KEY = Ed25519PrivateKey.generate()
OTHER_KEY = Ed25519PrivateKey.generate()
SUBMISSION = "a1b2c3d4e5f6a7b8c9d0"


def public_jwk(key, kid: str) -> dict:
	return {**json.loads(jwt.algorithms.OKPAlgorithm.to_jwk(key.public_key())), "kid": kid}


def make_token(key=CENTRAL_KEY, kid="central-1", **overrides) -> str:
	now = int(time.time())
	claims = {
		"iss": ISSUER,
		"aud": AUDIENCE,
		"iat": now,
		"exp": now + 300,
		"jti": frappe.generate_hash(length=16),
		"scope": "team-identity",
		"sub": "TEAM-00042",
		"team_name": "Acme",
		"hosts": ["acme.frappe.cloud"],
		**overrides,
	}
	return jwt.encode(claims, key, algorithm="EdDSA", headers={"kid": kid})


class TestReceiveTrialFeedback(IntegrationTestCase):
	def setUp(self):
		self.enterContext(patch.dict(frappe.conf, CONF))
		frappe.cache.set_value(JWKS_CACHE_KEY, [public_jwk(CENTRAL_KEY, "central-1")])

	def tearDown(self):
		frappe.cache.delete_value(JWKS_CACHE_KEY)
		frappe.db.rollback()

	def receive(self, token: str, submission_id: str = SUBMISSION) -> dict:
		return receive_trial_feedback(
			token=token,
			submission_id=submission_id,
			email="owner@acme.test",
			full_name="Ada Owner",
			reasons=["Pricing is not clear"],
			note="Call me",
			contact_requested=True,
		)

	def test_records_verified_feedback_as_a_queued_integration_request(self):
		name = self.receive(make_token())["request"]

		request = frappe.get_doc("Integration Request", name)
		data = json.loads(request.data)
		self.assertEqual((request.integration_request_service, request.status), (SERVICE, "Queued"))
		self.assertEqual(request.request_id, f"TEAM-00042:{SUBMISSION}")
		self.assertEqual(
			(data["team"], data["team_name"], data["hosts"]), ("TEAM-00042", "Acme", ["acme.frappe.cloud"])
		)
		self.assertEqual(
			(data["email"], data["reasons"], data["note"]),
			("owner@acme.test", ["Pricing is not clear"], "Call me"),
		)
		self.assertTrue(data["contact_requested"])

	def test_records_a_resent_submission_once(self):
		first = self.receive(make_token())["request"]
		second = self.receive(make_token())["request"]

		self.assertEqual(first, second)

	def test_refuses_when_the_site_does_not_take_trial_feedback(self):
		with patch.dict(frappe.conf, {"trial_feedback_intake": 0}):
			self.assertRaises(frappe.PermissionError, self.receive, make_token())

	def test_refuses_when_central_is_not_configured(self):
		with patch.dict(frappe.conf, {"central_issuer": None}):
			self.assertRaises(frappe.PermissionError, self.receive, make_token())

	def test_refuses_when_the_audience_is_not_configured(self):
		with patch.dict(frappe.conf, {"trial_feedback_audience": None}):
			self.assertRaises(frappe.PermissionError, self.receive, make_token())

	def test_refuses_a_token_signed_by_another_key(self):
		self.assertRaises(frappe.PermissionError, self.receive, make_token(key=OTHER_KEY))

	def test_refuses_a_token_with_an_unknown_key_id(self):
		self.assertRaises(frappe.PermissionError, self.receive, make_token(kid="unknown"))

	def test_refuses_a_token_for_another_service(self):
		self.assertRaises(frappe.PermissionError, self.receive, make_token(aud="https://other.example.test"))

	def test_refuses_a_token_from_another_issuer(self):
		self.assertRaises(frappe.PermissionError, self.receive, make_token(iss="https://evil.example.test"))

	def test_refuses_a_token_with_another_scope(self):
		self.assertRaises(frappe.PermissionError, self.receive, make_token(scope="bench"))

	def test_refuses_an_expired_token(self):
		token = make_token(iat=int(time.time()) - 600, exp=int(time.time()) - 60)
		self.assertRaises(frappe.PermissionError, self.receive, token)

	def test_refuses_a_replayed_token(self):
		token = make_token()
		self.receive(token)
		self.assertRaises(frappe.PermissionError, self.receive, token, "f0e1d2c3b4a5f6e7d8c9")

	def test_refuses_an_invalid_submission_id(self):
		self.assertRaises(frappe.ValidationError, self.receive, make_token(), "../not-an-id")

	def test_refuses_an_invalid_email_before_using_the_token(self):
		token = make_token()
		self.assertRaises(
			frappe.ValidationError,
			receive_trial_feedback,
			token=token,
			submission_id=SUBMISSION,
			email="not-an-email",
		)
		self.receive(token)

	def test_refuses_when_central_keys_cannot_be_read(self):
		frappe.cache.delete_value(JWKS_CACHE_KEY)
		with patch.object(
			trial_feedback.requests, "get", side_effect=trial_feedback.requests.ConnectionError
		):
			self.assertRaises(frappe.PermissionError, self.receive, make_token())


class TestSubmitTrialFeedback(IntegrationTestCase):
	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def test_refuses_a_site_outside_frappe_cloud(self):
		with patch.dict(frappe.conf, {"pilot_endpoint": None, "pilot_auth_token": None}):
			self.assertRaises(frappe.PermissionError, submit_trial_feedback, ["Pricing is not clear"], "")

	def test_refuses_a_user_who_is_not_a_system_manager(self):
		frappe.set_user("Guest")
		self.assertRaises(frappe.PermissionError, submit_trial_feedback, [], "")

	def test_saves_the_feedback_in_the_outbox_before_queueing_it(self):
		conf = {"pilot_endpoint": "https://pilot.example.test", "pilot_auth_token": "t"}
		with patch.dict(frappe.conf, conf), patch.object(trial_feedback.frappe, "enqueue") as enqueue:
			submit_trial_feedback(["Pricing is not clear"], "Call me", True)

		[row] = outbox()
		feedback = json.loads(row.data)
		self.assertEqual(enqueue.call_args.args[0], "crm.integrations.trial_feedback.send_feedback")
		self.assertEqual(enqueue.call_args.kwargs["request"], row.name)
		self.assertEqual((feedback["reasons"], feedback["note"]), (["Pricing is not clear"], "Call me"))
		self.assertEqual(feedback["email"], frappe.db.get_value("User", "Administrator", "email"))
		self.assertTrue(feedback["contact_requested"])
		self.assertRegex(feedback["submission_id"], r"^[a-z0-9]{20}$")


def make_feedback() -> dict:
	return {
		"submission_id": SUBMISSION,
		"email": "owner@acme.test",
		"full_name": "Ada Owner",
		"reasons": ["Pricing is not clear"],
		"note": "Call me",
		"contact_requested": True,
	}


def outbox() -> list:
	return frappe.get_all(
		"Integration Request",
		filters={"integration_request_service": OUTBOX_SERVICE, "status": "Queued"},
		fields=["name", "data"],
	)


def queue_in_outbox(minutes_ago: int = 0) -> str:
	request = frappe.get_doc(
		{
			"doctype": "Integration Request",
			"integration_request_service": OUTBOX_SERVICE,
			"status": "Queued",
			"data": json.dumps(make_feedback()),
		}
	).insert(ignore_permissions=True)
	created = add_to_date(now_datetime(), minutes=-minutes_ago)
	frappe.db.set_value("Integration Request", request.name, "creation", created, update_modified=False)
	return request.name


def status(name: str) -> str:
	return frappe.db.get_value("Integration Request", name, "status")


class TestSendFeedback(IntegrationTestCase):
	def setUp(self):
		self.client = MagicMock()
		self.client.post.return_value = {"token": "signed"}
		self.client.site_path.side_effect = lambda path: f"sites/acme/{path}"
		self.enterContext(
			patch("frappe.integrations.frappe_providers.cloud_settings.PilotClient", return_value=self.client)
		)
		self.post = self.enterContext(patch.object(trial_feedback.requests, "post"))
		self.answer(200, {"message": {"request": "IR-0001"}})

	def tearDown(self):
		frappe.db.rollback()

	def answer(self, status_code: int, body: dict):
		self.post.return_value = MagicMock(status_code=status_code, json=MagicMock(return_value=body))

	def test_sends_central_token_and_feedback_to_frappe_crm(self):
		name = queue_in_outbox()
		send_feedback(name)

		self.client.post.assert_called_once_with(
			"sites/acme/central/central.api.pilot.get_team_identity_token",
			{"audience": "https://crm.frappe.io"},
		)
		url, body = self.post.call_args.args[0], self.post.call_args.kwargs["json"]
		self.assertEqual(
			url, "https://crm.frappe.io/api/method/crm.api.trial_feedback.receive_trial_feedback"
		)
		self.assertEqual(
			(body["token"], body["submission_id"], body["contact_requested"]), ("signed", SUBMISSION, True)
		)
		self.assertEqual(status(name), "Completed")

	def test_keeps_feedback_queued_when_delivery_fails(self):
		self.post.side_effect = trial_feedback.requests.ConnectionError
		name = queue_in_outbox()
		send_feedback(name)

		self.assertEqual(status(name), "Queued")

	def test_does_not_count_a_redirect_as_delivered(self):
		self.answer(302, {})
		name = queue_in_outbox()
		send_feedback(name)

		self.assertEqual(status(name), "Queued")

	def test_does_not_count_an_answer_without_a_request_as_delivered(self):
		self.answer(200, {"message": {}})
		name = queue_in_outbox()
		send_feedback(name)

		self.assertEqual(status(name), "Queued")

	def test_retry_delivers_pending_feedback(self):
		name = queue_in_outbox(minutes_ago=15)
		retry_pending_feedback()

		self.assertEqual(self.post.call_count, 1)
		self.assertEqual(status(name), "Completed")

	def test_retry_leaves_feedback_whose_first_send_may_still_be_running(self):
		name = queue_in_outbox(minutes_ago=2)
		retry_pending_feedback()

		self.post.assert_not_called()
		self.assertEqual(status(name), "Queued")

	def test_retry_keeps_feedback_that_fails_again(self):
		self.post.side_effect = trial_feedback.requests.ConnectionError
		name = queue_in_outbox(minutes_ago=15)
		retry_pending_feedback()

		self.assertEqual(status(name), "Queued")

	def test_retry_gives_up_on_feedback_over_a_day_old(self):
		name = queue_in_outbox(minutes_ago=25 * 60)
		retry_pending_feedback()

		self.post.assert_not_called()
		self.assertEqual(status(name), "Cancelled")
