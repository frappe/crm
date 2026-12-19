# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import set_request

from crm.api.connector import (
	CLIENT_ID,
	continue_to_connector,
	ensure_gateway_client,
	has_pending_return,
	return_to_connector,
)

GATEWAY = "https://gateway.example.test"
RETURN_TO = f"{GATEWAY}/connect/return?flow=abc"


class TestConnector(IntegrationTestCase):
	def setUp(self):
		self.enterContext(patch.dict(frappe.conf, {"mcp_gateway_url": GATEWAY}))
		self.enterContext(patch("crm.www.crm.will_see_guided_setup", return_value=False))
		set_request(method="GET", path="/", base_url="https://acme.example.test")

	def tearDown(self):
		frappe.cache.delete_value(f"crm_connector_return:{frappe.session.user}")
		frappe.local.response.pop("type", None)
		frappe.local.response.pop("location", None)
		frappe.db.rollback()

	def test_returns_to_the_gateway_with_the_address_the_request_came_in_on(self):
		return_to_connector(RETURN_TO)

		self.assertEqual(frappe.local.response["type"], "redirect")
		self.assertEqual(frappe.local.response["location"], f"{RETURN_TO}&site=acme.example.test")

	def test_a_site_in_guided_setup_returns_to_the_gateway_after_it(self):
		with patch("crm.www.crm.will_see_guided_setup", return_value=True):
			return_to_connector(RETURN_TO)

		self.assertEqual(frappe.local.response["location"], "/crm/setup")
		self.assertTrue(has_pending_return())

		continue_to_connector()

		self.assertEqual(frappe.local.response["location"], f"{RETURN_TO}&site=acme.example.test")
		self.assertFalse(has_pending_return())

	def test_continuing_without_a_pending_return_opens_the_crm(self):
		continue_to_connector()

		self.assertEqual(frappe.local.response["location"], "/crm")

	def test_refuses_anything_but_the_gateway(self):
		for url in ("https://evil.example.test/connect/return", "http://gateway.example.test/connect/return"):
			with self.assertRaises(frappe.PermissionError):
				return_to_connector(url)

	def test_refuses_the_gateway_when_it_is_turned_off(self):
		with patch.dict(frappe.conf, {"disable_mcp_gateway": 1}):
			with self.assertRaises(frappe.PermissionError):
				return_to_connector(RETURN_TO)

	def test_gateway_client_is_public_and_redirects_only_to_the_gateway(self):
		frappe.delete_doc_if_exists("OAuth Client", CLIENT_ID)
		ensure_gateway_client()

		client = frappe.get_doc("OAuth Client", CLIENT_ID)
		self.assertEqual(client.redirect_uris, f"{GATEWAY}/site/callback")
		self.assertEqual(client.token_endpoint_auth_method, "None")
		self.assertTrue(client.skip_authorization)

	def test_gateway_client_follows_a_new_gateway_address(self):
		ensure_gateway_client()
		with patch.dict(frappe.conf, {"mcp_gateway_url": "https://other.example.test"}):
			ensure_gateway_client()

		redirect = frappe.db.get_value("OAuth Client", CLIENT_ID, "redirect_uris")
		self.assertEqual(redirect, "https://other.example.test/site/callback")

	def test_an_existing_gateway_client_picks_up_changed_settings(self):
		ensure_gateway_client()
		frappe.db.set_value("OAuth Client", CLIENT_ID, "skip_authorization", 0)

		ensure_gateway_client()

		self.assertEqual(frappe.db.get_value("OAuth Client", CLIENT_ID, "skip_authorization"), 1)

	def test_turning_the_gateway_off_removes_the_client_and_its_tokens(self):
		ensure_gateway_client()
		token = frappe.get_doc(
			{
				"doctype": "OAuth Bearer Token",
				"client": CLIENT_ID,
				"user": "Administrator",
				"scopes": "all",
				"access_token": frappe.generate_hash(),
				"refresh_token": frappe.generate_hash(),
				"expires_in": 3600,
			}
		).insert(ignore_permissions=True)

		with patch.dict(frappe.conf, {"disable_mcp_gateway": 1}):
			ensure_gateway_client()

		self.assertFalse(frappe.db.exists("OAuth Client", CLIENT_ID))
		self.assertFalse(frappe.db.exists("OAuth Bearer Token", token.name))

	def test_a_turned_off_gateway_creates_no_client(self):
		frappe.delete_doc_if_exists("OAuth Client", CLIENT_ID)
		with patch.dict(frappe.conf, {"disable_mcp_gateway": 1}):
			ensure_gateway_client()

		self.assertFalse(frappe.db.exists("OAuth Client", CLIENT_ID))
