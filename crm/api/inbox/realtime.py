import frappe
from frappe.utils import add_days, now_datetime, parse_json

EVENT = "crm_inbox_update"
ITEM = "CRM Inbox Item"
SHARED_VIEWS_KEY = "crm_inbox_shared_views"
# an Unmatched row with no message for this long drops out
UNMATCHED_DAYS = 30


def notify(changed: dict[str | None, list[str]], watchers: bool = True):
	"""Send each affected user their changed item names and new counts; Unassigned has no one.

	With `watchers`, users with a pinned view of these holders' items get the event with no
	items and no counts. Unmatched rows are in no such view.
	"""
	for user, names in changed.items():
		if user:
			frappe.publish_realtime(
				EVENT, {"items": names, "counts": get_counts(user)}, user=user, after_commit=True
			)
	if not watchers:
		return
	holders = {user or None for user in changed}
	for user in get_watchers(holders) - holders:
		frappe.publish_realtime(EVENT, {"items": []}, user=user, after_commit=True)


def get_watchers(holders: set[str | None]) -> set[str]:
	"""Users whose pinned Everyone, Unassigned or teammate view shows items of these holders (None = Unassigned)."""
	if not holders:
		return set()
	return {
		user
		for user, scope, teammate in get_shared_views()
		if scope == "all"
		or (scope == "unassigned" and None in holders)
		or (scope == "user" and teammate in holders)
	}


def get_shared_views() -> list[tuple[str, str, str | None]]:
	"""(user, scope, teammate) of each pinned Inbox view that shows other users' items."""
	return frappe.cache.get_value(SHARED_VIEWS_KEY, generator=load_shared_views)


def load_shared_views() -> list[tuple[str, str, str | None]]:
	rows = frappe.get_all(
		"CRM View Settings",
		filters={"dt": ITEM, "is_standard": 0, "pinned": 1, "user": ("is", "set")},
		fields=["user", "filters"],
	)
	views = []
	for row in rows:
		scope, teammate = get_shared_scope(row.filters)
		if scope:
			views.append((row.user, scope, teammate))
	return views


def get_shared_scope(filters: str | None) -> tuple[str | None, str | None]:
	"""A stored view's shared scope and teammate; (None, None) for an own or unreadable one.

	A bad row is skipped, not raised: every Inbox write reads these views.
	"""
	try:
		filters = parse_json(filters or "{}")
	except ValueError:
		return None, None
	if not isinstance(filters, dict):
		return None, None
	scope = filters.get("scope")
	teammate = filters.get("user")
	if scope == "user" and isinstance(teammate, str) and teammate:
		return scope, teammate
	if scope in ("all", "unassigned"):
		return scope, None
	return None, None


def clear_shared_views():
	"""Drop the cached watchers now and again after the commit, so no writer caches the old rows."""
	drop_shared_views()
	frappe.db.after_commit.add(drop_shared_views)


def drop_shared_views():
	frappe.cache.delete_value(SHARED_VIEWS_KEY)


def get_counts(user: str) -> dict:
	"""The user's open Inbox items (read or unread), snoozed items and Unmatched rows."""
	rows = frappe.get_all(
		ITEM,
		filters={"user": user, "status": ("in", ("Open", "Snoozed")), "reference_name": ("is", "set")},
		fields=["status", {"COUNT": "*", "as": "count"}],
		group_by="status",
	)
	counts = {row.status: row.count for row in rows}
	return {
		"inbox": counts.get("Open", 0),
		"snoozed": counts.get("Snoozed", 0),
		"unmatched": frappe.db.count(ITEM, get_unmatched_filters(user)),
	}


def get_unmatched_filters(user: str) -> dict:
	"""The user's Unmatched rows: open, not discarded, with a message in the last 30 days."""
	return {
		"user": user,
		"status": "Open",
		"reference_name": ("is", "not set"),
		"is_discarded": 0,
		"last_message_at": (">=", get_unmatched_since()),
	}


def get_unmatched_since():
	return add_days(now_datetime(), -UNMATCHED_DAYS)
