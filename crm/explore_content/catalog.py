"""Compile the Markdown catalog into a searchable index and article documents."""

import hashlib
import json
import re
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit

CONTENT = Path(__file__).parent / "entries"
SLUG = re.compile(r"(?=.{1,80}$)[a-z0-9]+(?:-[a-z0-9]+)*")
VERSION = re.compile(r"\d+\.\d+\.\d+")
TOPICS = {"pipeline", "communication", "automation", "reporting", "integrations", "customization"}
ACTIONS = {"leads", "deals", "dashboard", "workflow-automations", "sla-policies", "assignment-rules", "erpnext"}
KINDS = {"feature", "guide", "release"}
CHANNELS = {"stable", "nightly"}


def check_entry(entry: dict) -> None:
	"""Reject unsupported metadata at publish time and at ingestion."""
	required = ("id", "title", "summary", "kind", "locale")
	if any(not isinstance(entry.get(key), str) or not entry[key].strip() for key in required):
		raise ValueError("Missing or invalid required fields")
	if not SLUG.fullmatch(entry["id"]) or entry["kind"] not in KINDS:
		raise ValueError("Invalid entry ID or kind")
	if entry["kind"] != "release" and entry.get("topic") not in TOPICS:
		raise ValueError("Invalid topic")
	if entry.get("action") and entry["action"] not in ACTIONS:
		raise ValueError("Unknown action")
	check_availability(entry)
	check_links(entry)
	for key in ("keywords", "related"):
		if not isinstance(entry.get(key), list) or not all(isinstance(value, str) for value in entry[key]):
			raise ValueError(f"Invalid {key}")


def check_availability(entry: dict) -> None:
	"""Validate product compatibility and release channels."""
	for key in ("since", "until"):
		if key in entry and (not isinstance(entry[key], str) or not VERSION.fullmatch(entry[key])):
			raise ValueError(f"Invalid {key} version")
	if entry.get("since") and entry.get("until") and version(entry["since"]) >= version(entry["until"]):
		raise ValueError("Invalid compatibility range")
	if entry["kind"] == "release" and ("since" not in entry or entry.get("channel") not in CHANNELS):
		raise ValueError("Release entries require since and channel")


def check_links(entry: dict) -> None:
	"""Validate external destinations used by the catalog."""
	for key in ("docs", "media"):
		if key not in entry:
			continue
		value = entry[key]
		if not isinstance(value, str):
			raise ValueError(f"Invalid {key} link")
		url = urlsplit(value)
		if url.scheme != "https" or url.username or url.password or not url.hostname:
			raise ValueError(f"Invalid {key} link")
	if "media" in entry and not (isinstance(entry.get("media_alt"), str) and entry["media_alt"].strip()):
		raise ValueError("Media requires alternative text")


def version(value: str) -> tuple[int, ...]:
	"""Return the three numeric components of an installed or published version."""
	match = VERSION.match(value)
	return tuple(map(int, match.group().split("."))) if match else (0, 0, 0)


def eligible(entry: dict, installed: str, channel: str) -> bool:
	"""Check version bounds and keep release announcements in their own channel."""
	current = version(installed)
	if entry.get("since") and current < version(entry["since"]):
		return False
	if entry.get("until") and current >= version(entry["until"]):
		return False
	return entry["kind"] != "release" or entry["channel"] == channel


def encode(document: dict) -> bytes:
	"""Encode a document identically for hashing and publication."""
	return json.dumps(document, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()


def fingerprint(document: dict) -> str:
	"""Return the immutable identifier for this document revision."""
	return hashlib.sha256(encode(document)).hexdigest()


@lru_cache(maxsize=1)
def bundled() -> tuple[dict, dict]:
	"""Return the starter manifest and article map."""
	return compile_catalog(CONTENT)


def compile_catalog(directory: Path) -> tuple[dict, dict]:
	"""Load and validate all articles, then build their content-addressed manifest."""
	entries, articles = [], {}
	for path in sorted(directory.glob("*.md")):
		entry, article = read_entry(path)
		article_hash = fingerprint(article)
		entries.append({**entry, "article": article_hash})
		articles[article_hash] = article
	if not entries:
		raise ValueError("The Explore CRM catalog is empty")
	ids = {entry["id"] for entry in entries}
	for entry in entries:
		if set(entry["related"]) - ids:
			raise ValueError(f"Unknown related entry in {entry['id']}")
	return {"schema": 1, "entries": entries}, articles


def read_entry(path: Path) -> tuple[dict, dict]:
	"""Parse JSON metadata and a Markdown body from an article file."""
	try:
		start, metadata, markdown = path.read_text(encoding="utf-8").split("---\n", 2)
		entry = json.loads(metadata)
		if start or not isinstance(entry, dict) or not markdown.strip():
			raise ValueError("Expected metadata and an article body")
		check_entry(entry)
		if path.stem != entry["id"]:
			raise ValueError("Filename must match the entry ID")
	except ValueError as error:
		raise ValueError(f"{path.name}: {error}") from error
	return entry, {"id": entry["id"], "markdown": markdown.strip()}
