import frappe
from frappe.utils import add_days, now_datetime

EVENT = "crm_inbox_update"
ITEM = "CRM Inbox Item"
# an Unmatched row with no message for this long drops out
UNMATCHED_DAYS = 30


def notify(changed: dict[str | None, list[str]]):
	"""Send each affected user their changed item names and new counts; Unassigned has no one."""
	for user, names in changed.items():
		if user:
			frappe.publish_realtime(
				EVENT, {"items": names, "counts": get_counts(user)}, user=user, after_commit=True
			)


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
