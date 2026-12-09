# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

import json
import time
from unittest.mock import patch

import frappe
import jwt
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from frappe.tests import IntegrationTestCase

<<<<<<< HEAD
from crm.api.trial_feedback import receive_trial_feedback, submit_trial_feedback
=======
from crm.api.trial_feedback import receive_trial_feedback
>>>>>>> f0ff3c7 (test: trial feedback intake records the app)
from crm.integrations import trial_feedback
from crm.integrations.trial_feedback import JWKS_CACHE_KEY, SERVICE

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
			app="helpdesk",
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
		self.assertEqual(data["app"], "helpdesk")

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
