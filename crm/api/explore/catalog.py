"""Authenticated access to the Explore CRM catalog."""

from typing import Literal

import frappe
from frappe.defaults import get_defaults_for, set_user_default

from crm import __version__
from crm.explore_content.catalog import SLUG, eligible, version
from crm.explore_content.feed import get_article, get_manifest, publisher


@frappe.whitelist(methods=["GET"])
def get_catalog(releases_only: bool = False) -> dict:
	"""Return `{entries, unread}`: eligible entries and unread release IDs.

	releases_only: return only release entries
	"""
	_, channel, entries = catalog()
	releases = sorted(
		(entry for entry in entries if entry["kind"] == "release"),
		key=lambda entry: version(entry["since"]),
		reverse=True,
	)
	defaults = get_defaults_for(frappe.session.user)
	unread = [entry["id"] for entry in releases if not defaults.get(read_key(channel, entry["id"]))]
	visible = (
		releases if releases_only else releases + [entry for entry in entries if entry["kind"] != "release"]
	)
	return {"entries": [public_entry(entry) for entry in visible], "unread": unread}


@frappe.whitelist(methods=["GET"])
def get_entry(entry_id: str) -> dict:
	"""Return `{state, entry, markdown}` for one article.

	entry_id: the article's slug
	"""
	base, _, entries = catalog()
	entry = find_entry(entries, entry_id)
	if not entry:
		return {"state": "missing", "entry": None, "markdown": ""}
	article = get_article(base, entry)
	return {
		"state": "ready" if article else "unavailable",
		"entry": public_entry(entry),
		"markdown": article["markdown"] if article else "",
	}


@frappe.whitelist(methods=["POST"])
def mark_release_read(entry_id: str) -> dict:
	"""Mark a release read for the current user; return `{read}`.

	entry_id: the release's slug
	"""
	_, channel, entries = catalog()
	entry = find_entry(entries, entry_id)
	read = bool(entry and entry["kind"] == "release")
	if read:
		key = read_key(channel, entry_id)
		if not get_defaults_for(frappe.session.user).get(key):
			set_user_default(key, "1")
	return {"read": read}


def catalog() -> tuple[str | None, Literal["stable", "nightly"], list[dict]]:
	"""Resolve compatibility against the version of CRM serving the site."""
	channel = "nightly" if "-" in __version__ else "stable"
	base = publisher()
	manifest = get_manifest(base, channel)
	entries = [entry for entry in manifest["entries"] if eligible(entry, __version__, channel)]
	return base, channel, entries


def find_entry(entries: list[dict], entry_id: str) -> dict | None:
	if not SLUG.fullmatch(entry_id):
		return None
	return next((entry for entry in entries if entry["id"] == entry_id), None)


def read_key(channel: str, entry_id: str) -> str:
	return f"crm_explore_{channel}_{entry_id}"


def public_entry(entry: dict) -> dict:
	fields = (
		"id",
		"kind",
		"topic",
		"title",
		"summary",
		"keywords",
		"related",
		"action",
		"docs",
		"media",
		"media_alt",
		"since",
	)
	return {field: entry[field] for field in fields if field in entry}
