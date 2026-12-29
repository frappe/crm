import json
from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase
from requests import ConnectionError

from crm.api.explore import catalog, updates, wiki
from crm.tests.test_record_api import AgentApiRules

INDEX = """# CRM

## CRM

- **What's New**
  - [WhatsApp on every lead](https://docs.frappe.io/crm/whats-new/whatsapp.md): Chat from a lead.
- [Getting Started](https://docs.frappe.io/crm/introduction.md)
  - [Introduction](https://docs.frappe.io/crm/introduction.md)
- **Lead Syncing**
  - [Facebook / Instagram](https://docs.frappe.io/crm/lead-syncing/meta.md)
- **Integrations**
  - [Frappe CRM Twilio Integration](https://docs.frappe.io/crm/twilio.md)
  - [Elsewhere](https://example.test/crm/other.md)
"""

PAGE = """---
title: "Any"
updated: "2026-12-18"
---

:::tip
Start a free trial.
:::

![](/files/hero image (1).png)

Call customers from **CRM**. It logs [every call](/crm/call-log).

## Set up `Twilio`
"""


def fake_fetch(url):
	return INDEX if url.endswith("llms.txt") else PAGE


class TestExplore(IntegrationTestCase):
	def setUp(self):
		self.clear_cache()
		self.addCleanup(self.clear_cache)
		self.fetch = self.enterContext(patch.object(wiki, "fetch", side_effect=fake_fetch))

	def clear_cache(self):
		for key in (wiki.ENTRIES, wiki.MARKDOWN, wiki.FRESH):
			frappe.cache.delete_value(key)

	def test_index_keeps_sections_and_skips_other_sites(self):
		entries = {entry["id"]: entry for entry in wiki.parse_index(INDEX)}
		self.assertEqual(list(entries), ["whats-new/whatsapp", "introduction", "lead-syncing/meta", "twilio"])
		self.assertEqual(entries["whats-new/whatsapp"]["kind"], "release")
		self.assertEqual(entries["whats-new/whatsapp"]["summary"], "Chat from a lead.")
		self.assertEqual(entries["lead-syncing/meta"]["section"], "Capturing Leads")
		self.assertEqual(entries["twilio"]["title"], "Twilio")

	def test_page_details(self):
		details, markdown = wiki.parse_page(PAGE)
		self.assertEqual(
			details,
			{
				"summary": "Call customers from CRM.",
				"keywords": ["Set up Twilio"],
				"updated": "2026-12-18",
				"media": "/files/hero image (1).png",
			},
		)
		self.assertTrue(markdown.startswith(":::tip"))

	def test_old_copy_is_served_while_it_refreshes(self):
		entries = wiki.get_entries()
		frappe.cache.delete_value(wiki.FRESH)
		calls = self.fetch.call_count
		with patch.object(frappe, "enqueue") as enqueue:
			self.assertEqual(wiki.get_entries(), entries)
			self.assertEqual(wiki.get_entries(), entries)
		enqueue.assert_called_once()
		self.assertEqual(self.fetch.call_count, calls)

	def test_last_good_copy_survives_an_outage(self):
		entries = wiki.get_entries()
		self.fetch.side_effect = ConnectionError
		wiki.refresh()
		self.assertEqual(wiki.get_entries(), entries)
		self.assertEqual(catalog.get_entry("twilio")["state"], "ready")

	def test_unreachable_docs_are_not_requested_again_at_once(self):
		self.fetch.side_effect = ConnectionError
		self.assertEqual(catalog.get_catalog()["entries"], [])
		self.assertEqual(catalog.get_catalog()["entries"], [])
		self.fetch.assert_called_once()

	def test_one_broken_page_does_not_hide_the_others(self):
		def broken(url):
			if url.endswith("twilio.md"):
				raise ConnectionError
			return fake_fetch(url)

		self.fetch.side_effect = broken
		self.assertEqual(len(wiki.get_entries()), 4)
		self.assertEqual(catalog.get_entry("twilio")["state"], "unavailable")
		self.assertEqual(catalog.get_entry("introduction")["state"], "ready")

	def test_update_note_is_for_newer_feature_releases_of_the_installed_crm(self):
		release = {"app_name": "crm", "current_version": "16.8.0", "available_version": "16.10.0"}
		update = {"current": "16.8.0", "available": "16.10.0"}
		cases = (
			("16.8.0", {"minor": [release]}, update),
			("16.8.0", {"major": [release]}, update),
			("16.8.0", {"patch": [release]}, None),
			("16.8.0", {"minor": [{**release, "app_name": "erpnext"}]}, None),
			("16.10.0", {"minor": [release]}, None),
			("16.8.0", None, None),
		)
		for installed, found, expected in cases:
			with (
				self.subTest(installed=installed, found=found),
				patch.object(updates, "__version__", installed),
				patch.object(frappe.cache, "get_value", return_value=found and json.dumps(found)),
			):
				self.assertEqual(updates.get_feature_update(), expected)

	def test_get_catalog_contract(self):
		result = catalog.get_catalog()
		self.assertEqual(set(result), {"entries", "unread", "update"})
		self.assertEqual(
			set(result["entries"][0]),
			{"id", "kind", "section", "title", "summary", "keywords", "updated", "media"},
		)
		releases = catalog.get_catalog(releases_only=True)["entries"]
		self.assertEqual([entry["id"] for entry in releases], ["whats-new/whatsapp"])

	def test_get_entry_contract(self):
		result = catalog.get_entry("twilio")
		self.assertEqual(set(result), {"state", "entry", "markdown"})
		self.assertEqual(result["entry"]["id"], "twilio")
		self.assertIsInstance(result["markdown"], str)
		calls = self.fetch.call_count
		self.assertEqual(catalog.get_entry("../secret")["state"], "missing")
		self.assertEqual(self.fetch.call_count, calls)

	def test_mark_release_read_contract(self):
		with self.set_user("test@example.com"):
			frappe.defaults.clear_user_default(catalog.READ_KEY)
			self.assertEqual(catalog.get_catalog()["unread"], ["whats-new/whatsapp"])
			self.assertEqual(catalog.mark_release_read("twilio"), {"read": False})
			self.assertEqual(catalog.mark_release_read("whats-new/whatsapp"), {"read": True})
			self.assertEqual(catalog.get_catalog()["unread"], [])


class TestExploreApiRules(AgentApiRules, IntegrationTestCase):
	api_module = catalog
	methods = frozenset({"get_catalog", "get_entry", "mark_release_read"})
	reads = frozenset({"get_catalog", "get_entry"})
