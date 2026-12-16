from unittest import TestCase
from unittest.mock import patch

from requests import ConnectionError

from crm.api.explore import catalog as explore
from crm.explore_content.catalog import bundled, eligible, fingerprint
from crm.explore_content.feed import check_manifest, get_manifest


class TestExploreCatalog(TestCase):
	def test_bundled_articles_match_manifest(self):
		manifest, articles = bundled()
		for entry in manifest["entries"]:
			article = articles[entry["article"]]
			self.assertEqual(article["id"], entry["id"])
			self.assertEqual(fingerprint(article), entry["article"])

	def test_release_eligibility(self):
		release = {"kind": "release", "channel": "stable", "since": "2.1.0", "until": "3.0.0"}
		self.assertFalse(eligible(release, "2.0.9", "stable"))
		self.assertFalse(eligible(release, "2.1.0-dev", "nightly"))
		self.assertTrue(eligible(release, "2.10.0", "stable"))
		self.assertFalse(eligible(release, "3.0.0", "stable"))

	def test_wrong_channel_cannot_be_published(self):
		manifest, _ = bundled()
		with self.assertRaisesRegex(ValueError, "different channel"):
			check_manifest(manifest, "nightly")

	@patch("crm.explore_content.feed.fetch_json", side_effect=ConnectionError)
	@patch("crm.explore_content.feed.frappe")
	def test_catalog_remains_available_when_publisher_is_down(self, frappe, fetch_json):
		base = "https://content.example.test"
		key = f"crm:explore:{base}:stable"
		stale = {"schema": 1, "entries": [{"id": "cached-entry"}]}
		contents = {key: stale}
		frappe.cache.get_value.side_effect = contents.get
		frappe.cache.set_value.side_effect = lambda name, value, **kwargs: contents.update({name: value})
		self.assertEqual(get_manifest(base, "stable"), stale)
		self.assertEqual(get_manifest(base, "stable"), stale)
		fetch_json.assert_called_once()
		self.assertEqual(get_manifest(base, "nightly"), bundled()[0])

	@patch("crm.api.explore.catalog.get_defaults_for", return_value={})
	@patch("crm.api.explore.catalog.frappe")
	@patch("crm.api.explore.catalog.publisher", return_value=None)
	@patch("crm.api.explore.catalog.__version__", "2.0.0-dev")
	def test_get_catalog_contract(self, _publisher, _frappe, _defaults):
		result = explore.get_catalog()
		self.assertEqual(set(result), {"entries", "unread"})
		self.assertTrue(all(isinstance(entry["id"], str) for entry in result["entries"]))
		self.assertEqual(result["unread"], ["explore-crm-nightly"])
		summary = explore.get_catalog(releases_only=True)
		self.assertEqual([entry["id"] for entry in summary["entries"]], result["unread"])

	@patch("crm.api.explore.catalog.publisher", return_value=None)
	def test_get_entry_contract(self, _publisher):
		result = explore.get_entry("workflow-automations")
		self.assertEqual(set(result), {"state", "entry", "markdown"})
		self.assertEqual(result["state"], "ready")
		self.assertEqual(result["entry"]["id"], "workflow-automations")
		self.assertIsInstance(result["markdown"], str)
		self.assertEqual(explore.get_entry("unknown")["state"], "missing")

	@patch("crm.api.explore.catalog.set_user_default")
	@patch("crm.api.explore.catalog.get_defaults_for", return_value={})
	@patch("crm.api.explore.catalog.frappe")
	@patch("crm.api.explore.catalog.publisher", return_value=None)
	@patch("crm.api.explore.catalog.__version__", "2.0.0-dev")
	def test_mark_release_read_contract(self, _publisher, _frappe, _defaults, set_default):
		self.assertEqual(explore.mark_release_read("explore-crm-2-0"), {"read": False})
		self.assertEqual(explore.mark_release_read("workflow-automations"), {"read": False})
		set_default.assert_not_called()
		self.assertEqual(explore.mark_release_read("explore-crm-nightly"), {"read": True})
		set_default.assert_called_once_with("crm_explore_nightly_explore-crm-nightly", "1")
