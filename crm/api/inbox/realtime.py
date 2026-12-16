import frappe

EVENT = "crm_inbox_update"
ITEM = "CRM Inbox Item"


def notify(changed: dict[str | None, list[str]]):
	"""Send each affected user their changed item names and new counts; Unassigned has no one."""
	for user, names in changed.items():
		if user:
			frappe.publish_realtime(
				EVENT, {"items": names, "counts": get_counts(user)}, user=user, after_commit=True
			)


def get_counts(user: str) -> dict:
	"""The user's open Inbox items (read or unread) and snoozed items."""
	rows = frappe.get_all(
		ITEM,
		filters={"user": user, "status": ("in", ("Open", "Snoozed")), "reference_name": ("is", "set")},
		fields=["status", {"COUNT": "*", "as": "count"}],
		group_by="status",
	)
	counts = {row.status: row.count for row in rows}
	return {"inbox": counts.get("Open", 0), "snoozed": counts.get("Snoozed", 0)}
