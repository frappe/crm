# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

import json
import time
from unittest.mock import MagicMock, patch

import frappe
import jwt
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from frappe.tests import IntegrationTestCase

from crm.api.trial_feedback import receive_trial_feedback, submit_trial_feedback
from crm.integrations import trial_feedback
from crm.integrations.trial_feedback import JWKS_CACHE_KEY, SERVICE, send_feedback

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

	def receive(self, token: str) -> dict:
		return receive_trial_feedback(
			token, "owner@acme.test", "Ada Owner", ["Pricing is not clear"], "Call me"
		)

	def test_records_verified_feedback_as_a_queued_integration_request(self):
		name = self.receive(make_token())["request"]

		request = frappe.get_doc("Integration Request", name)
		data = json.loads(request.data)
		self.assertEqual((request.integration_request_service, request.status), (SERVICE, "Queued"))
		self.assertEqual(
			(data["team"], data["team_name"], data["hosts"]), ("TEAM-00042", "Acme", ["acme.frappe.cloud"])
		)
		self.assertEqual(
			(data["email"], data["reasons"], data["note"]),
			("owner@acme.test", ["Pricing is not clear"], "Call me"),
		)

	def test_refuses_when_the_site_does_not_take_trial_feedback(self):
		with patch.dict(frappe.conf, {"trial_feedback_intake": 0}):
			self.assertRaises(frappe.PermissionError, self.receive, make_token())

	def test_refuses_when_central_is_not_configured(self):
		with patch.dict(frappe.conf, {"central_issuer": None}):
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
		self.assertRaises(frappe.PermissionError, self.receive, token)

	def test_refuses_an_invalid_email_before_using_the_token(self):
		token = make_token()
		self.assertRaises(frappe.ValidationError, receive_trial_feedback, token, "not-an-email")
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

	def test_refuses_a_site_outside_frappe_cloud(self):
		with patch.dict(frappe.conf, {"pilot_endpoint": None, "pilot_auth_token": None}):
			self.assertRaises(frappe.PermissionError, submit_trial_feedback, ["Pricing is not clear"], "")

	def test_refuses_a_user_who_is_not_a_system_manager(self):
		frappe.set_user("Guest")
		self.assertRaises(frappe.PermissionError, submit_trial_feedback, [], "")

	def test_queues_the_feedback_on_a_frappe_cloud_site(self):
		conf = {"pilot_endpoint": "https://pilot.example.test", "pilot_auth_token": "t"}
		with patch.dict(frappe.conf, conf), patch.object(trial_feedback.frappe, "enqueue") as enqueue:
			submit_trial_feedback(["Pricing is not clear"], "Call me")

		kwargs = enqueue.call_args.kwargs
		self.assertEqual(enqueue.call_args.args[0], "crm.integrations.trial_feedback.send_feedback")
		self.assertEqual((kwargs["reasons"], kwargs["note"]), (["Pricing is not clear"], "Call me"))
		self.assertEqual(kwargs["email"], frappe.db.get_value("User", "Administrator", "email"))


class TestSendFeedback(IntegrationTestCase):
	def test_sends_central_token_and_feedback_to_frappe_crm(self):
		client = MagicMock()
		client.post.return_value = {"token": "signed"}
		client.site_path.side_effect = lambda path: f"sites/acme/{path}"
		cloud_settings = "frappe.integrations.frappe_providers.cloud_settings.PilotClient"
		with (
			patch(cloud_settings, return_value=client),
			patch.object(trial_feedback.requests, "post") as post,
		):
			send_feedback("owner@acme.test", "Ada Owner", ["Pricing is not clear"], "Call me")

		client.post.assert_called_once_with(
			"sites/acme/central/central.api.pilot.get_team_identity_token",
			{"audience": "https://crm.frappe.io"},
		)
		url, body = post.call_args.args[0], post.call_args.kwargs["json"]
		self.assertEqual(
			url, "https://crm.frappe.io/api/method/crm.api.trial_feedback.receive_trial_feedback"
		)
		self.assertEqual(
			(body["token"], body["email"], body["note"]), ("signed", "owner@acme.test", "Call me")
		)
