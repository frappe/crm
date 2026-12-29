"""Read the CRM space of the public Frappe docs and keep the last good copy in cache."""

import re
from concurrent.futures import ThreadPoolExecutor

import frappe
import requests

from crm import __version__

SPACE = "https://docs.frappe.io/crm"
RELEASES = "What's New"
SECTIONS = {
	"Setup Guide": "Getting Started",
	"Frappe CRM Mobile": "Getting Started",
	"Lead Syncing": "Capturing Leads",
}
REFRESH_SECONDS = 6 * 60 * 60
RETRY_SECONDS = 10 * 60
COLD_RETRY_SECONDS = 10
MAX_BYTES = 1_000_000
HEADERS = {"User-Agent": f"FrappeCRM/{__version__}"}

ENTRIES = "crm_explore_entries"
MARKDOWN = "crm_explore_markdown"
FRESH = "crm_explore_fresh"

GROUP = re.compile(r"- (?:\*\*(?P<name>.+)\*\*|\[(?P<link>.+?)\]\()")
PAGE = re.compile(rf"  - \[(?P<title>.+?)\]\({re.escape(SPACE)}/(?P<id>[\w/-]+)\.md\)(?:: (?P<summary>.+))?")
IMAGE = re.compile(r"!\[[^\]]*\]\((.+?\.(?:png|jpe?g|gif|webp))\)", re.IGNORECASE)


def get_entries() -> list[dict]:
	"""Return the cached pages, refreshing old ones in the background. Empty when the docs are unreachable."""
	entries = frappe.cache.get_value(ENTRIES)
	if frappe.cache.get_value(FRESH):
		return entries or []
	if not entries:
		return refresh()
	frappe.cache.set_value(FRESH, 1, expires_in_sec=RETRY_SECONDS)
	frappe.enqueue(refresh, queue="short", job_id="crm_explore_refresh", deduplicate=True)
	return entries


def get_markdown(entry_id: str) -> str | None:
	return frappe.cache.hget(MARKDOWN, entry_id)


def refresh() -> list[dict]:
	"""Fetch every page and replace the cached copy only when the page list loads."""
	try:
		index = parse_index(fetch(f"{SPACE}/llms.txt"))
		if not index:
			raise ValueError("The docs list no CRM pages")
	except (requests.RequestException, ValueError):
		frappe.logger("crm.explore").warning("Could not refresh Explore CRM", exc_info=True)
		retry = RETRY_SECONDS if frappe.cache.get_value(ENTRIES) else COLD_RETRY_SECONDS
		frappe.cache.set_value(FRESH, 1, expires_in_sec=retry)
		return []
	return store(index)


def store(index: list[dict]) -> list[dict]:
	with ThreadPoolExecutor(8) as pool:
		documents = list(pool.map(fetch_page, index))
	entries = []
	for entry, document in zip(index, documents, strict=True):
		if document:
			details, markdown = parse_page(document)
			frappe.cache.hset(MARKDOWN, entry["id"], markdown)
			entry = {**entry, **details, "summary": entry["summary"] or details["summary"]}
		entries.append(entry)
	frappe.cache.set_value(ENTRIES, entries)
	frappe.cache.set_value(FRESH, 1, expires_in_sec=REFRESH_SECONDS if all(documents) else RETRY_SECONDS)
	return entries


def fetch_page(entry: dict) -> str | None:
	"""Return one page, or None so that a single broken page does not hide the others."""
	try:
		return fetch(f"{SPACE}/{entry['id']}.md")
	except (requests.RequestException, ValueError):
		return None


def fetch(url: str) -> str:
	with requests.get(url, headers=HEADERS, timeout=(2, 5), allow_redirects=False, stream=True) as response:
		response.raise_for_status()
		if response.status_code != 200:
			raise ValueError("Expected HTTP 200")
		data = bytearray()
		for chunk in response.iter_content(chunk_size=16384):
			data.extend(chunk)
			if len(data) > MAX_BYTES:
				raise ValueError("The page exceeds the size limit")
		return data.decode("utf-8")


def parse_index(text: str) -> list[dict]:
	"""Return the pages of a space's llms.txt, each with its sidebar section."""
	section, entries = "", []
	for line in text.splitlines():
		if group := GROUP.match(line):
			section = group["name"] or group["link"]
		elif page := PAGE.match(line):
			entries.append(new_entry(section, page))
	return entries


def new_entry(section: str, page: re.Match) -> dict:
	release = section.replace("’", "'").lower() == RELEASES.lower()
	return {
		"id": page["id"],
		"kind": "release" if release else "page",
		"section": SECTIONS.get(section, section),
		"title": re.sub(r"^Frappe CRM (.+) Integration$", r"\1", page["title"]),
		"summary": page["summary"] or "",
		"keywords": [],
		"updated": None,
		"media": None,
	}


def parse_page(document: str) -> tuple[dict, str]:
	"""Split a page into its details and its Markdown body."""
	parts = document.split("---\n", 2)
	head, body = (parts[1], parts[2]) if len(parts) == 3 and not parts[0] else ("", document)
	updated = re.search(r'^updated: "?(\d{4}-\d{2}-\d{2})', head, re.MULTILINE)
	image = IMAGE.search(body)
	details = {
		"summary": first_sentence(body),
		"keywords": [plain(heading) for heading in re.findall(r"^#{2,3} (.+)$", body, re.MULTILINE)],
		"updated": updated[1] if updated else None,
		"media": image[1] if image else None,
	}
	return details, body.strip()


def first_sentence(body: str) -> str:
	body = re.sub(r"^:::.*?^:::\s*$", "", body, flags=re.DOTALL | re.MULTILINE)
	for block in re.split(r"\n\s*\n", body):
		if re.match(r"\s*(#|\||!\[|<|```|[-*] |\d+\.)", block):
			continue
		if text := " ".join(plain(block).split()):
			return re.split(r"(?<=[.!?])\s", text)[0]
	return ""


def plain(text: str) -> str:
	text = re.sub(r"!\[.*?\]\(.*?\)|<[^>]+>", "", text)
	text = re.sub(r"\[(.+?)\]\(.*?\)", r"\1", text)
	return re.sub(r"[*`]", "", text).strip()
