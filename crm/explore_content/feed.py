"""Load catalog content from the configured publisher with a bundled fallback."""

import json
import re
from urllib.parse import urlsplit

import frappe
import requests

from crm.explore_content.catalog import bundled, check_entry, fingerprint

HASH = re.compile(r"[0-9a-f]{64}")
REFRESH_SECONDS = 600
RETRY_SECONDS = 60
MAX_BYTES = 2_000_000


def publisher() -> str | None:
	"""Return the HTTPS publisher configured by the site operator."""
	base = frappe.conf.get("crm_explore_publisher")
	if not isinstance(base, str):
		return None
	try:
		url = urlsplit(base)
		if url.scheme == "https" and url.hostname and not any((url.username, url.password, url.query, url.fragment)):
			return base.rstrip("/")
	except ValueError:
		pass
	frappe.logger("crm.explore").warning("Ignoring invalid crm_explore_publisher")
	return None


def get_manifest(base: str | None, channel: str) -> dict:
	"""Return the latest valid channel manifest, using last known good content on failure."""
	if not base:
		return bundled()[0]
	key = f"crm:explore:{base}:{channel}"
	manifest = frappe.cache.get_value(key)
	if frappe.cache.get_value(f"{key}:fresh"):
		return manifest or bundled()[0]
	try:
		manifest = fetch_json(f"{base}/{channel}/manifest.json")
		check_manifest(manifest, channel)
	except (requests.RequestException, ValueError, TypeError):
		frappe.logger("crm.explore").warning("Could not refresh the %s catalog", channel)
		frappe.cache.set_value(f"{key}:fresh", True, expires_in_sec=RETRY_SECONDS)
		return frappe.cache.get_value(key) or bundled()[0]
	frappe.cache.set_value(key, manifest)
	frappe.cache.set_value(f"{key}:fresh", True, expires_in_sec=REFRESH_SECONDS)
	return manifest


def check_manifest(manifest: dict, channel: str) -> None:
	"""Validate identifiers, article addresses and relationships before accepting a manifest."""
	entries = manifest.get("entries")
	if manifest.get("schema") != 1 or not isinstance(entries, list) or not entries:
		raise ValueError("Unsupported manifest")
	ids = set()
	for entry in entries:
		if not isinstance(entry, dict):
			raise ValueError("Invalid entry")
		check_entry(entry)
		if entry["id"] in ids or not isinstance(entry.get("article"), str) or not HASH.fullmatch(entry["article"]):
			raise ValueError("Invalid or duplicate article")
		if entry["kind"] == "release" and entry["channel"] != channel:
			raise ValueError("Release belongs to a different channel")
		ids.add(entry["id"])
	if any(set(entry["related"]) - ids for entry in entries):
		raise ValueError("Missing related article")


def get_article(base: str | None, entry: dict) -> dict | None:
	"""Load the immutable article selected by the manifest."""
	revision = entry["article"]
	local = bundled()[1]
	if revision in local:
		return local[revision]
	if not base:
		return None
	try:
		return remote_article(base, revision, entry["id"])
	except (requests.RequestException, ValueError):
		frappe.logger("crm.explore").warning("Could not load article %s", entry["id"])
		return next((article for article in local.values() if article["id"] == entry["id"]), None)


def remote_article(base: str, revision: str, entry_id: str) -> dict:
	key = f"crm:explore:{base}:article:{revision}"
	if cached := frappe.cache.get_value(key):
		return cached
	article = fetch_json(f"{base}/articles/{revision}.json")
	if article.get("id") != entry_id or not isinstance(article.get("markdown"), str) or fingerprint(article) != revision:
		raise ValueError("Article does not match its manifest")
	frappe.cache.set_value(key, article, expires_in_sec=604800)
	return article


def fetch_json(url: str) -> dict:
	with requests.get(url, timeout=(2, 3), allow_redirects=False, stream=True) as response:
		response.raise_for_status()
		if response.status_code != 200:
			raise ValueError("Expected HTTP 200")
		data = bytearray()
		for chunk in response.iter_content(chunk_size=16384):
			data.extend(chunk)
			if len(data) > MAX_BYTES:
				raise ValueError("Explore CRM document exceeds the size limit")
		document = json.loads(data.decode("utf-8"))
		if not isinstance(document, dict):
			raise ValueError("Expected a JSON object")
		return document
