from unittest.mock import patch
from urllib.parse import urlparse

import frappe

from crm.tests import OTHER_HOST, CRMTestCase, request_from_other_host
from crm.utils import site_url
from crm.utils.site_url import get_site_url


class TestSiteUrl(CRMTestCase):
	"""get_site_url keeps the site's host and takes only the scheme from the request."""

	def test_host_is_the_site_not_the_request(self):
		with request_from_other_host():
			self.assertIn(OTHER_HOST, frappe.utils.get_url())
			url = urlparse(get_site_url("/crm/leads"))
		self.assertEqual((url.scheme, url.hostname, url.path), ("http", frappe.local.site, "/crm/leads"))

	def test_https_request_keeps_https(self):
		with request_from_other_host(scheme="https"):
			url = urlparse(get_site_url("/crm"))
		self.assertEqual((url.scheme, url.hostname), ("https", frappe.local.site))

	def test_https_from_a_tls_proxy_keeps_https(self):
		with request_from_other_host(headers={"X-Forwarded-Proto": "https"}):
			url = urlparse(get_site_url("/crm"))
		self.assertEqual((url.scheme, url.hostname), ("https", frappe.local.site))

	def test_host_name_wins(self):
		with request_from_other_host(scheme="https"):
			frappe.local.conf.host_name = "http://crm.example.com"
			url = urlparse(get_site_url("/crm"))
		self.assertEqual((url.scheme, url.hostname, url.path), ("http", "crm.example.com", "/crm"))

	def test_absolute_url_is_kept(self):
		with request_from_other_host(scheme="https"):
			self.assertEqual(
				get_site_url("http://cdn.example.com/logo.png"), "http://cdn.example.com/logo.png"
			)

	def test_older_frappe_without_allow_header_override(self):
		with patch.object(site_url, "CAN_IGNORE_REQUEST_HOST", False):
			with request_from_other_host(headers={"X-Forwarded-Proto": "https"}):
				request = frappe.local.request
				url = urlparse(get_site_url("/crm"))
				self.assertIs(frappe.local.request, request)
		self.assertEqual((url.scheme, url.hostname), ("https", frappe.local.site))

	def test_exotel_callback_uses_site_host(self):
		from crm.integrations.exotel.handler import get_status_updater_url

		with request_from_other_host():
			self.assertEqual(urlparse(get_status_updater_url()).hostname, frappe.local.site)

	def test_invitation_uses_site_host(self):
		invitation = frappe.new_doc("CRM Invitation")
		invitation.email = "invitee@example.com"
		invitation.key = "test-key"
		with request_from_other_host(), patch("frappe.sendmail") as send, patch.object(invitation, "db_set"):
			invitation.invite_via_email()
		url = urlparse(send.call_args.kwargs["args"]["invite_link"])
		self.assertEqual(url.hostname, frappe.local.site)
		self.assertEqual(url.query, "key=test-key")
