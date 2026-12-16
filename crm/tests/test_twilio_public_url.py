from urllib.parse import urlparse

import frappe
from frappe.tests import IntegrationTestCase

from crm.fcrm.doctype.crm_twilio_settings import crm_twilio_settings
from crm.integrations.twilio import utils as twilio_utils
from crm.tests import OTHER_HOST, request_from_other_host

PATH = "/api/method/crm.integrations.twilio.api.voice"


class TestTwilioPublicUrl(IntegrationTestCase):
	def get_public_urls(self):
		return [twilio_utils.get_public_url(PATH), crm_twilio_settings.get_public_url(PATH)]

	def test_public_url_uses_the_site_host_not_the_request_host(self):
		with request_from_other_host():
			self.assertIn(OTHER_HOST, frappe.utils.get_url())
			urls = self.get_public_urls()
		for url in urls:
			self.assertEqual(urlparse(url).hostname, frappe.local.site)
			self.assertEqual(urlparse(url).path, PATH)

	def test_public_url_keeps_https_behind_a_tls_proxy(self):
		with request_from_other_host(headers={"X-Forwarded-Proto": "https"}):
			urls = self.get_public_urls()
		for url in urls:
			self.assertEqual(urlparse(url).scheme, "https")
			self.assertEqual(urlparse(url).hostname, frappe.local.site)
