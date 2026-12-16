import frappe
from frappe.permissions import get_cached_doctypes_with_read, get_valid_perms
from frappe.utils import add_days, add_to_date, now_datetime

from crm.api.generic_pages import get_doctype_slug, get_doctype_slugs
from crm.api.search.records import get_titled_records
from crm.fcrm.doctype.crm_task.rules import is_follow_up
from crm.palette_recent import RECENT_LIMIT, RecentItems
from crm.record_search import SEARCH_TYPES

UPCOMING_LIMIT = 5
UPCOMING_TASK_DAYS = 7
UPCOMING_SLA_HOURS = 24
# Anything older than this is backlog, not something to surface as upcoming.
OVERDUE_GRACE_DAYS = 3
SLA_DUE_STATUSES = ["First Response Due", "Rolling Response Due"]
OPEN_TASK_STATUSES = ["Done", "Canceled"]
DOCTYPE_LIMIT = 8


def get_title_fields(doctypes: list[str]) -> dict[str, str]:
	"""Each doctype's title field in one query, not one DocType meta each; the sidebar doctypes
	use the field record search names them by."""
	rows = frappe.get_all(
		"DocType", filters={"name": ["in", doctypes]}, fields=["name", "title_field"], as_list=True
	)
	return {**dict(rows), **{doctype: config[1] for doctype, config in SEARCH_TYPES.items()}}


def get_creatable_doctypes() -> set[str]:
	"""The doctypes the user's roles may create, from DocPerm and Custom DocPerm."""
	return {perm.parent for perm in get_valid_perms() if perm.create and not perm.permlevel}


def get_upcoming():
	"""Tasks due soon and SLA response deadlines, nearest first."""
	items = _upcoming_tasks() + _upcoming_slas()
	items.sort(key=lambda item: item["due"])
	return items[:UPCOMING_LIMIT]


def _upcoming_tasks():
	if not frappe.has_permission("CRM Task", "read"):
		return []
	rows = frappe.get_list(
		"CRM Task",
		fields=["name", "title", "status", "due_date", "all_day", "reference_doctype", "reference_docname"],
		filters={
			"status": ["not in", OPEN_TASK_STATUSES],
			"assigned_to": frappe.session.user,
			"due_date": ["between", _window(UPCOMING_TASK_DAYS * 24)],
		},
		order_by="due_date asc",
		limit_page_length=UPCOMING_LIMIT,
	)
	return [_upcoming_task(row) for row in rows]


def _upcoming_task(row):
	reference = SEARCH_TYPES.get(row.reference_doctype)
	has_parent = bool(row.reference_docname and get_doctype_slug(row.reference_doctype or ""))
	return {
		"kind": "task",
		"name": row.name,
		"title": row.title,
		"label": "Follow-up" if is_follow_up(row) else "Task",
		"due": str(row.due_date),
		"all_day": row.all_day,
		"route": reference[0] if reference and row.reference_docname else "Tasks",
		"route_name": row.reference_docname if reference else None,
		# a task opens its parent record, else its own dialog
		"reference_doctype": row.reference_doctype if has_parent else "CRM Task",
		"reference_name": row.reference_docname if has_parent else row.name,
	}


def _window(hours):
	now = now_datetime()
	return [add_days(now, -OVERDUE_GRACE_DAYS), add_to_date(now, hours=hours)]


def _upcoming_slas():
	items = []
	for doctype, (route, title_field, _fields) in SEARCH_TYPES.items():
		if doctype not in ("CRM Lead", "CRM Deal") or not frappe.has_permission(doctype, "read"):
			continue
		items.extend(_upcoming_sla(doctype, route, title_field))
	return items


def _upcoming_sla(doctype, route, title_field):
	rows = frappe.get_list(
		doctype,
		fields=["name", title_field, "response_by"],
		filters={
			"sla_status": ["in", SLA_DUE_STATUSES],
			"response_by": ["between", _window(UPCOMING_SLA_HOURS)],
			"_assign": ["like", f"%{frappe.session.user}%"],
		},
		order_by="response_by asc",
		limit_page_length=UPCOMING_LIMIT,
	)
	return [
		{
			"kind": "sla",
			"name": row.name,
			"title": row.get(title_field) or row.name,
			"label": "Response due",
			"due": str(row.response_by),
			"route": route,
			"route_name": row.name,
			"reference_doctype": doctype,
			"reference_name": row.name,
		}
		for row in rows
	]


def parse_recent(value: str | None):
	try:
		recent = frappe.parse_json(value or "{}")
	except (TypeError, ValueError):
		return {}
	return recent if isinstance(recent, dict) else {}


def as_match(row: dict):
	"""A record row in `search`'s `matches` shape: other matched values in `keywords`, and the
	deprecated `route`."""
	config = SEARCH_TYPES.get(row["doctype"])
	return {
		"doctype": row["doctype"],
		"name": row["name"],
		"title": row["title"],
		"route": config[0] if config else None,
		"keywords": _keywords(row, config[2]) if config else row["content"],
	}


def search_doctypes(query: str):
	"""The readable doctypes that open in CRM with the query in their name, best match first."""
	needle = query.lower()
	named = [doctype for doctype in get_doctype_slugs().values() if needle in doctype.lower()]
	if not named:
		return []
	readable = set(get_cached_doctypes_with_read(frappe.session.user))
	found = sorted(
		(doctype for doctype in named if doctype in readable),
		key=lambda doctype: (_match_tier(doctype.lower(), needle), doctype),
	)
	return [{"doctype": doctype} for doctype in found[:DOCTYPE_LIMIT]]


def _match_tier(name: str, needle: str) -> int:
	"""0 when the name starts with the needle, 1 when a later word does, 2 inside a word."""
	if name.startswith(needle):
		return 0
	return 1 if f" {needle}" in name else 2


def _keywords(row, search_fields: list[str]):
	"""Non-title matched values, so the client can rank title hits above them."""
	return " ".join(str(row.get(field)) for field in ["name", *search_fields] if row.get(field))


def get_recent_with_items(recent: dict) -> tuple[list[dict], list[dict]]:
	"""The titled records of `recent` and of the saved items, then the saved items still readable."""
	items = RecentItems().get()
	names = {doctype: list(values) for doctype, values in recent.items() if isinstance(values, list)}
	for item in items:
		if item.get("doctype") and item.get("name"):
			names.setdefault(item["doctype"], []).append(item["name"])
	rows = _get_recent({doctype: list(dict.fromkeys(values)) for doctype, values in names.items()})
	readable = {(row["doctype"], row["name"]) for row in rows}
	return rows, [
		item for item in items if item.get("command") or (item.get("doctype"), item.get("name")) in readable
	]


def _get_recent(recent: dict):
	results = []
	for doctype, names in recent.items():
		if isinstance(names, list) and _opens_for_user(doctype):
			results.extend(get_titled_records(doctype, names[: 2 * RECENT_LIMIT]))
	return results


def _opens_for_user(doctype: str) -> bool:
	return bool(get_doctype_slug(doctype)) and frappe.has_permission(doctype, "read")
