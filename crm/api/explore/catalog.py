"""Explore CRM: the pages of the Frappe CRM docs, read inside CRM."""

import frappe
from frappe.defaults import get_user_default, set_user_default

from crm.api.explore.updates import get_feature_update
from crm.api.explore.wiki import get_entries, get_markdown, is_fetching

READ_KEY = "crm_explore_read_release"


@frappe.whitelist(methods=["GET"])
def get_catalog(releases_only: bool = False) -> dict:
	"""Return `{entries, loading, unread, update}` for the CRM docs.

	`loading` is true while the first copy is on its way; `unread` lists unread release IDs; `update` is `{current, available}` when a
	newer feature release of CRM exists, else None.

	releases_only: return only release entries
	"""
	entries = get_entries()
	loading = not entries and is_fetching()
	latest = latest_release(entries)
	unread = [latest] if latest and get_user_default(READ_KEY) != latest else []
	if releases_only:
		entries = [entry for entry in entries if entry["kind"] == "release"]
	return {"entries": entries, "loading": loading, "unread": unread, "update": get_feature_update()}


@frappe.whitelist(methods=["GET"])
def get_entry(entry_id: str) -> dict:
	"""Return `{state, entry, markdown}` for one page.

	entry_id: the page's path in the CRM docs, such as `automations/introduction`
	"""
	entry = next((entry for entry in get_entries() if entry["id"] == entry_id), None)
	if not entry:
		return {"state": "missing", "entry": None, "markdown": ""}
	markdown = get_markdown(entry)
	state = "unavailable" if markdown is None else "ready"
	return {"state": state, "entry": entry, "markdown": markdown or ""}


@frappe.whitelist(methods=["POST"])
def mark_release_read(entry_id: str) -> dict:
	"""Mark the latest release read for the current user; return `{read}`.

	entry_id: the release's path in the CRM docs
	"""
	read = entry_id == latest_release(get_entries())
	if read and get_user_default(READ_KEY) != entry_id:
		set_user_default(READ_KEY, entry_id)
	return {"read": read}


def latest_release(entries: list[dict]) -> str | None:
	"""Return the first release in the docs sidebar, where the newest goes on top."""
	return next((entry["id"] for entry in entries if entry["kind"] == "release"), None)
