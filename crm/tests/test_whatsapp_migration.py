from unittest.mock import patch

import frappe
from frappe.tests import UnitTestCase

from crm.patches.v1_0.migrate_from_frappe_whatsapp import _api_url
from crm.tests import requires_whatsapp


@requires_whatsapp
class TestCopiedApiUrl(UnitTestCase):
	"""WA Settings refuses an API URL that is not a public https host, which would stop the migration."""

	def setUp(self):
		self.enterContext(patch.dict(frappe.conf, {"allow_tests": 0}))

	def test_meta_url_is_copied(self):
		self.assertEqual(_api_url("https://graph.facebook.com"), "https://graph.facebook.com")

	def test_url_settings_would_refuse_is_skipped(self):
		for url in ("http://graph.facebook.com", "graph.facebook.com", "https://user@graph.facebook.com"):
			with self.subTest(url=url):
				self.assertIsNone(_api_url(url))

	def test_missing_url_is_skipped(self):
		self.assertIsNone(_api_url(None))
