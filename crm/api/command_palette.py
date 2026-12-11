import sqlite3
from collections import defaultdict

import frappe
from frappe.permissions import get_cached_doctypes_with_read
from frappe.search.sqlite_search import SQLiteSearchIndexMissingError
from frappe.utils import add_days, add_to_date, now_datetime

from crm.api.generic_pages import get_doctype_slug, get_doctype_slugs
from crm.fcrm.doctype.crm_task.rules import is_follow_up
from crm.global_search import get_readable_global_search_doctypes, search_global_index
from crm.record_search import RECORD_SEARCHES, SEARCH_TYPES, can_serve
from crm.search_sqlite import CRMSearch

UPCOMING_LIMIT = 5
ACTIVITY_LIMIT = 5
UPCOMING_TASK_DAYS = 7
UPCOMING_SLA_HOURS = 24
# Anything older than this is backlog, not something to surface as upcoming.
OVERDUE_GRACE_DAYS = 3
SLA_DUE_STATUSES = ["First Response Due", "Rolling Response Due"]
OPEN_TASK_STATUSES = ["Done", "Canceled"]

# one query on Frappe's global search index finds records of every other doctype
GLOBAL_SEARCH_LIMIT = 10
GLOBAL_SEARCH_MIN_LENGTH = 3
DOCTYPE_LIMIT = 8
# The activity index matches only whole words under 4 characters, so 2 find next to nothing.
ACTIVITY_MIN_LENGTH = 3

# The record index hands frappe.get_list a doctype's matches, newest first, in growing slices
# until 5 rows are readable. Past the last slice the text is common: LIKE finds 5 rows sooner.
CANDIDATE_SLICES = (50, 250, 1000)


@frappe.whitelist(methods=["GET", "POST"])
def search(
	query: str = "",
	recent_names: str | None = None,
	include_activity: bool = True,
	include_doctypes: bool = True,
) -> dict[str, list[dict]]:
	"""Return permission-filtered records for the command palette.

	query: the text to look for; under 2 characters returns only `recent` and `upcoming`.
	recent_names: a JSON object of doctype to the names the user opened last, for `recent`.
	include_activity: false leaves `activity` empty, for a client that asks `search_activity`
	on its own so records need not wait for the slower activity index.
	include_doctypes: false leaves `doctypes` empty, for a client that matches the rows of
	`get_searchable_doctypes` itself.

	Returns {matches, doctypes, activity, recent, upcoming}: 5 records per sidebar doctype and 10
	others in `matches`, 8 `doctypes`, 5 `activity` and `upcoming`, 5 per doctype in `recent`.
	A record opens by its `doctype` and `name`, a doctype's list by its `doctype`, an activity hit
	by `parent_doctype` and `parent_name`, an upcoming item by `reference_doctype` and
	`reference_name` (no name: the doctype's list). `route` and `route_name` are deprecated: set
	for the sidebar doctypes only.
	"""
	query = (query or "").strip()
	recent = _parse_recent(recent_names)
	with_activity = include_activity and len(query) >= ACTIVITY_MIN_LENGTH
	return {
		"matches": _search_all(query) + _search_other_doctypes(query) if len(query) >= 2 else [],
		"doctypes": _search_doctypes(query) if include_doctypes and len(query) >= 2 else [],
		"activity": _search_activity(query) if with_activity else [],
		"recent": _get_recent(recent) if not query else [],
		"upcoming": _get_upcoming() if not query else [],
	}


@frappe.whitelist(methods=["GET"])
def search_activity(query: str) -> list[dict]:
	"""Find comments, notes and emails that match the query, at most 5.

	query: the text to look for; under 3 characters returns nothing.

	Returns one row per readable record: `parent_doctype`, `parent_name` and `parent_title` (the
	record it opens), `source_doctype` and `source_name` (the comment, note or email), `title`,
	`snippet` and `hash` (the timeline row to scroll to). `route` and `route_name` are deprecated.
	"""
	query = (query or "").strip()
	return _search_activity(query) if len(query) >= ACTIVITY_MIN_LENGTH else []


@frappe.whitelist(methods=["GET"])
def get_searchable_doctypes() -> list[dict]:
	"""List the doctypes the user can read that open in CRM, by name.

	Returns one `{doctype}` row per doctype, at most one per doctype on the site. A client loads
	it once and matches the query against `doctype` itself, then calls `search` with
	`include_doctypes` false.
	"""
	readable = set(get_cached_doctypes_with_read(frappe.session.user))
	return [{"doctype": doctype} for doctype in sorted(set(get_doctype_slugs().values()) & readable)]


def _get_upcoming():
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


def _parse_recent(value: str | None):
	try:
		recent = frappe.parse_json(value or "{}")
	except (TypeError, ValueError):
		return {}
	return recent if isinstance(recent, dict) else {}


def _search_all(query: str):
	results = []
	for doctype, config in SEARCH_TYPES.items():
		if frappe.has_permission(doctype, "read"):
			results.extend(_search_doctype(doctype, config, query, _get_candidates(doctype, query)))
	return results


def _get_candidates(doctype: str, query: str) -> list[str] | None:
	"""The doctype's names the record index matches, newest first; None means search with LIKE."""
	if not can_serve(query):
		return None
	try:
		return RECORD_SEARCHES[doctype]().get_candidates(query, CANDIDATE_SLICES[-1])
	except (sqlite3.Error, SQLiteSearchIndexMissingError):
		frappe.log_error(title=f"CRM record search failed for {doctype}")
		return None


def _search_doctype(doctype: str, config: tuple, query: str, candidates: list[str] | None = None):
	"""The 5 newest readable rows with the query in a search field; from `candidates` when given."""
	_route, title_field, search_fields = config
	if candidates is None:
		rows = _get_rows(doctype, config, query)
	else:
		rows = _get_candidate_rows(doctype, config, query, candidates)
	return [{**_record(row, doctype, title_field), "keywords": _keywords(row, search_fields)} for row in rows]


def _get_candidate_rows(doctype: str, config: tuple, query: str, candidates: list[str]):
	rows, start = [], 0
	for end in CANDIDATE_SLICES:
		if len(rows) >= 5 or start >= len(candidates):
			break
		rows += _get_rows(doctype, config, query, candidates[start:end], limit=5 - len(rows))
		start = end
	return rows


def _get_rows(doctype: str, config: tuple, query: str, names: list[str] | None = None, limit: int = 5):
	_route, title_field, search_fields = config
	return frappe.get_list(
		doctype,
		fields=list(dict.fromkeys(["name", title_field, *search_fields])),
		filters={"name": ("in", names)} if names is not None else None,
		or_filters=[[field, "like", f"%{query}%"] for field in ["name", *search_fields]],
		order_by="modified desc",
		limit_page_length=limit,
	)


def _search_other_doctypes(query: str):
	"""Records of the other doctypes that open in CRM, from Frappe's global search index.

	The index holds only the doctypes and fields turned on in Global Search Settings.
	"""
	if len(query) < GLOBAL_SEARCH_MIN_LENGTH:
		return []
	opens = [doctype for doctype in get_doctype_slugs().values() if doctype not in SEARCH_TYPES]
	doctypes = get_readable_global_search_doctypes(opens)
	return [
		{
			"doctype": hit.doctype,
			"name": hit.name,
			"title": hit.title or hit.name,
			"route": None,
			"keywords": hit.content.replace("|||", " "),
		}
		for hit in search_global_index(query, doctypes, GLOBAL_SEARCH_LIMIT)[:GLOBAL_SEARCH_LIMIT]
	]


def _search_doctypes(query: str):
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


def _search_activity(query: str):
	"""Comments, notes and emails matching the query, one per readable record of a DocType in the
	sidebar (and Lead and Deal)."""
	search = CRMSearch()
	try:
		hits = search.search(query)["results"]
	except SQLiteSearchIndexMissingError:
		return []

	if search.is_post_filter_required:
		hits = _readable_hits(hits, search.get_readable_doctypes())
	targets = _activity_targets(hits)[:ACTIVITY_LIMIT]
	records = _activity_records([key for key, _hit in targets])
	return [_activity_row(hit, records[key]) for key, hit in targets if key in records]


def _readable_hits(hits: list[dict], doctypes: list[str]):
	hits = [hit for hit in hits if _parent_of(hit)[0] in doctypes]
	readable = _activity_records([_parent_of(hit) for hit in hits])
	return [hit for hit in hits if _parent_of(hit) in readable]


def _activity_targets(hits: list[dict]):
	"""Pair each hit with the record it opens, moving converted Lead hits to their readable Deal.

	Hits must already be limited to parents the user can read.
	"""
	deal_by_lead = _readable_deals_by_lead(hits)
	targets = {}
	for hit in hits:
		doctype, name = _parent_of(hit)
		if doctype == "CRM Lead" and name in deal_by_lead:
			doctype, name = "CRM Deal", deal_by_lead[name]
		targets.setdefault((doctype, name), hit)
	return list(targets.items())


def _readable_deals_by_lead(hits: list[dict]):
	leads = [hit["parent"].split(":", 1)[1] for hit in hits if hit["parent"].startswith("CRM Lead:")]
	if not leads:
		return {}
	deals = frappe.get_list("CRM Deal", filters={"lead": ["in", leads]}, fields=["name", "lead"])
	return {deal.lead: deal.name for deal in deals}


def _parent_of(hit: dict) -> tuple[str, str]:
	doctype, name = hit["parent"].split(":", 1)
	return doctype, name


def _activity_records(keys: list[tuple[str, str]]):
	names = defaultdict(list)
	for doctype, name in keys:
		names[doctype].append(name)
	return {
		(record["doctype"], record["name"]): record
		for doctype, doctype_names in names.items()
		for record in _recent_doctype(doctype, doctype_names)
	}


def _activity_row(hit: dict, record: dict):
	return {
		"source_doctype": hit["doctype"],
		"source_name": hit["name"],
		"parent_doctype": record["doctype"],
		"parent_name": record["name"],
		"parent_title": record["title"],
		"title": hit["title"],
		"snippet": hit["content"],
		"route": record["route"],
		"route_name": record["name"],
		"hash": hit["name"],
	}


def _get_recent(recent: dict):
	results = []
	for doctype, names in recent.items():
		if isinstance(names, list) and _opens_for_user(doctype):
			results.extend(_recent_doctype(doctype, names[:5]))
	return results


def _recent_doctype(doctype: str, names: list[str]):
	if not names:
		return []
	title_field = _title_field(doctype)
	fields = list(dict.fromkeys(["name", title_field]))
	rows = frappe.get_list(doctype, fields=fields, filters={"name": ["in", names]})
	by_name = {row.name: row for row in rows}
	return [_record(by_name[name], doctype, title_field) for name in names if name in by_name]


def _opens_for_user(doctype: str) -> bool:
	return bool(get_doctype_slug(doctype)) and frappe.has_permission(doctype, "read")


def _title_field(doctype: str) -> str:
	if doctype in SEARCH_TYPES:
		return SEARCH_TYPES[doctype][1]
	return frappe.get_meta(doctype).title_field or "name"


def _record(row, doctype: str, title_field: str):
	return {
		"doctype": doctype,
		"name": row.name,
		"title": row.get(title_field) or row.name,
		"route": SEARCH_TYPES[doctype][0] if doctype in SEARCH_TYPES else None,
	}
