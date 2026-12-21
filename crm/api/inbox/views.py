import frappe
from frappe.utils import parse_json

from crm.api.inbox.items import InboxQuery
from crm.api.inbox.writers import ITEM

SCOPES = ("me", "unassigned", "all", "user")
CHANNELS = ("Email", "WhatsApp", "Call")
# the sidebar shows few views; more is a misuse, not a reason for more queries
MAX_SIDEBAR_VIEWS = 50


def get_view_counts() -> dict[str, int]:
	"""Unread open items in each of the user's pinned Inbox views."""
	view = frappe.qb.DocType("CRM View Settings")
	views = (
		frappe.qb.from_(view)
		.select(view.name, view.filters)
		.where((view.dt == ITEM) & (view.is_standard == 0) & (view.pinned == 1))
		.where(view.user == frappe.session.user)
		.orderby(view.creation)
		.limit(MAX_SIDEBAR_VIEWS)
		.run(as_dict=True)
	)
	readable = InboxQuery().readable
	counts = {}
	# views with the same filters cost one query
	by_filters = {}
	for row in views:
		key = row.filters or "{}"
		if key not in by_filters:
			by_filters[key] = get_view_query(row.filters, readable).get_count()
		counts[str(row.name)] = by_filters[key]
	return counts


def get_view_query(filters: str | None, readable=None) -> InboxQuery:
	"""The Inbox folder's unread items a view's stored filters pick; unknown values are dropped, as the URL drops them."""
	filters = parse_json(filters or "{}") or {}
	scope = filters.get("scope") if filters.get("scope") in SCOPES else "me"
	user = filters.get("user") if scope == "user" else None
	if scope == "user" and not user:
		scope = "me"
	channel = filters.get("channel") if filters.get("channel") in CHANNELS else None
	return InboxQuery("Inbox", scope, user, channel, unread=True, readable=readable)
