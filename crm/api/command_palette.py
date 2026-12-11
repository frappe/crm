import sqlite3
from collections import defaultdict

import frappe
from frappe import _
from frappe.permissions import get_cached_doctypes_with_read, get_valid_perms
from frappe.search.sqlite_search import SQLiteSearchIndexMissingError
from frappe.utils import add_days, add_to_date, cint, now_datetime

from crm.api.generic_pages import get_doctype_slug, get_doctype_slugs
from crm.create_text_fields import get_cached_create_text_fields
from crm.fcrm.doctype.crm_task.rules import is_follow_up
from crm.global_search import get_readable_global_search_doctypes, search_global_index
from crm.palette_recent import RECENT_LIMIT, RecentItems
from crm.record_actions import get_actions
from crm.record_correction import get_correction
from crm.record_search import RECORD_SEARCHES, SEARCH_TYPES, can_serve
from crm.related_records import get_related_records as get_related
from crm.search_sqlite import CRMSearch

UPCOMING_LIMIT = 5
ACTIVITY_LIMIT = 5
UPCOMING_TASK_DAYS = 7
UPCOMING_SLA_HOURS = 24
# Anything older than this is backlog, not something to surface as upcoming.
OVERDUE_GRACE_DAYS = 3
SLA_DUE_STATUSES = ["First Response Due", "Rolling Response Due"]
OPEN_TASK_STATUSES = ["Done", "Canceled"]

RECORD_MIN_LENGTH = 2
RECORD_LIMIT = 5
MAX_RECORD_LIMIT = 20
# one query on Frappe's global search index finds records of every other doctype
GLOBAL_SEARCH_LIMIT = 10
# a global search hit's indexed text, cut around the match
CONTENT_LENGTH = 200
CONTENT_LEAD = 40
GLOBAL_SEARCH_MIN_LENGTH = 3
DOCTYPE_LIMIT = 8
# The activity index matches only whole words under 4 characters, so 2 find next to nothing.
ACTIVITY_MIN_LENGTH = 3

# The record index hands frappe.get_list a doctype's matches, newest first, in growing slices
# until `limit` rows are readable. Past the last slice the text is common: LIKE finds them sooner.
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

	Returns {matches, doctypes, activity, recent, recent_items, upcoming}: 5 records per sidebar
	doctype and 10 others in `matches`, 8 `doctypes`, 5 `activity` and `upcoming`. With no query,
	`recent` holds the readable records of `recent_names` and of the user's saved recent items, 10
	per doctype, with their titles; `recent_items` the saved items (see `save_recent_items`),
	newest first, a record only while the user can read it.
	Typed record search is `search_records`; `matches` holds its rows in the older shape, the
	matched fields joined in `keywords`.
	A record opens by its `doctype` and `name`, a doctype's list by its `doctype`, an activity hit
	by `parent_doctype` and `parent_name`, an upcoming item by `reference_doctype` and
	`reference_name` (no name: the doctype's list). `route` and `route_name` are deprecated: set
	for the sidebar doctypes only.
	"""
	query = (query or "").strip()
	with_records = len(query) >= RECORD_MIN_LENGTH
	with_activity = include_activity and len(query) >= ACTIVITY_MIN_LENGTH
	recent, recent_items = _get_recent_with_items(_parse_recent(recent_names)) if not query else ([], [])
	return {
		"matches": [_as_match(row) for row in _find_records(query)] if with_records else [],
		"doctypes": _search_doctypes(query) if include_doctypes and with_records else [],
		"activity": _search_activity(query) if with_activity else [],
		"recent": recent,
		"recent_items": recent_items,
		"upcoming": _get_upcoming() if not query else [],
	}


@frappe.whitelist(methods=["POST"])
def save_recent_items(items: list[dict]) -> list[dict]:
	"""Add one device's recent palette items to the user's; return the newest 5.

	items: this device's recent items, newest first, at most 5. A record is {doctype, name,
	used_at}, a palette command {command, used_at}: `command` is a palette row's id, matched against
	the palette's own rows, never run as a route; `used_at` is milliseconds since the epoch. Texts are
	1 to 140 printable characters; a record of a doctype that does not open in CRM is dropped.

	Returns the merged items in the same shape: the newest `used_at` first, each record or command
	once, 5 in all, so two devices that save in turn both keep their items. `search` returns them,
	as `recent_items`, with no query.
	"""
	return RecentItems().add(items)


# POST too: a list of doctypes does not fit a query string
@frappe.whitelist(methods=["GET", "POST"])
@frappe.read_only()
def search_records(
	query: str, doctypes: list[str] | None = None, limit: int = RECORD_LIMIT, suggest: bool = False
) -> list[dict]:
	"""Find the records the user can read whose fields hold the text, newest first.

	query: the text to look for, such as a name, an email or a phone fragment; under 2 characters
	returns nothing.
	doctypes: search only these doctypes, such as ["CRM Deal"]; default every doctype that opens in
	CRM. A doctype that does not exist or does not open in CRM raises DoesNotExistError; one the
	user cannot read gives no rows.
	limit: rows per doctype, 1 to 20; default 5. Other doctypes give at most twice `limit` in all.

	Returns one row per record: `doctype`, `name` (opens it) and `title`. CRM Lead, CRM Deal,
	Contact and CRM Organization rows add the fields searched, by field name: lead_name,
	organization, email, mobile_no (CRM Lead); organization, email, mobile_no (CRM Deal);
	full_name, email_id, mobile_no (Contact); organization_name, website (CRM Organization).
	Rows of other doctypes come from Frappe's global search, from 3 characters and only for the
	doctypes in Global Search Settings, and add `content`: the indexed text around the match, at
	most 200 characters.
	suggest: true to search a close spelling when the text finds no record, such as "sharma" for
	"sharmma"; default false. Only words of letters are corrected, by one edit, never an ID, a number,
	an email or a phone number. The rows found then each add `corrected_query`, the text they hold.
	"""
	query = (query or "").strip()
	if doctypes is not None:
		_check_searchable(doctypes)
	limit = max(1, min(cint(limit), MAX_RECORD_LIMIT))
	if len(query) < RECORD_MIN_LENGTH:
		return []
	rows = _find_records(query, doctypes, limit)
	if not rows and suggest:
		rows = _find_corrected_records(query, doctypes, limit)
	return [_with_short_content(row, row.get("corrected_query") or query) for row in rows]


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

	Returns one row per doctype, at most one per doctype on the site: `doctype`; `title_field`, the
	field that names a record; `in_record_search`, true when `search_records` finds its records
	(the sidebar doctypes, and the others in Global Search Settings); `can_create`, true when the
	user may create one; and `create_text_field`, the field a new record's typed name fills:
	`__newname` when the doctype is named by prompt, else its title field when that is plain text the
	user can type into, else null. A client loads it once and matches the query against `doctype`
	itself, then calls `search` with `include_doctypes` false.
	"""
	readable = set(get_cached_doctypes_with_read(frappe.session.user))
	doctypes = sorted(set(get_doctype_slugs().values()) & readable)
	searched = set(SEARCH_TYPES) | set(get_readable_global_search_doctypes(doctypes))
	title_fields = _get_title_fields(doctypes)
	creatable = _get_creatable_doctypes()
	text_fields = get_cached_create_text_fields()
	return [
		{
			"doctype": doctype,
			"title_field": title_fields.get(doctype) or "name",
			"in_record_search": doctype in searched,
			"can_create": doctype in creatable,
			"create_text_field": text_fields.get(doctype),
		}
		for doctype in doctypes
	]


@frappe.whitelist(methods=["GET"])
def get_record_actions(doctype: str, name: str) -> dict:
	"""Return what the palette needs to act on one record, such as a found lead.

	doctype: the record's doctype, such as "CRM Lead".
	name: the record's name; a record the user cannot read raises DoesNotExistError.

	Returns `status` (the record's status, or null when the doctype has none); `statuses`, the
	statuses the user may set, each {name, color}, in the doctype's order, at most 50, empty when
	the user may not write the record or the status is a workflow's, a submittable doctype's or
	read only; `emails` and `phones`, the record's Email and Phone field values that are set, by
	field name; `_assign`, the users the record is assigned to; `can_write`, true when the user may
	change it or its assignees; `can_email`, true when the user may send email from it.
	"""
	return get_actions(doctype, name)


@frappe.whitelist(methods=["GET"])
def get_related_records(doctype: str, name: str) -> list[dict]:
	"""List the records tied to one record, so its page's search can rank them first.

	doctype: the open record's doctype: "CRM Deal", "CRM Lead", "Contact" or "CRM Organization";
	any other gives no rows.
	name: the open record's name; a record the user cannot read raises DoesNotExistError.

	Returns rows in `search_records`' shape (`doctype`, `name`, `title` and the searched fields),
	the newest first, at most 20 per relation, only those the user can read: a deal's contacts, its
	organization and the lead it came from; a lead's deals; a contact's deals and organization (by
	`company_name`); an organization's contacts (by `company_name`) and deals.
	"""
	return get_related(doctype, name)


def _get_title_fields(doctypes: list[str]) -> dict[str, str]:
	"""Each doctype's title field in one query, not one DocType meta each; the sidebar doctypes
	use the field record search names them by."""
	rows = frappe.get_all(
		"DocType", filters={"name": ["in", doctypes]}, fields=["name", "title_field"], as_list=True
	)
	return {**dict(rows), **{doctype: config[1] for doctype, config in SEARCH_TYPES.items()}}


def _get_creatable_doctypes() -> set[str]:
	"""The doctypes the user's roles may create, from DocPerm and Custom DocPerm."""
	return {perm.parent for perm in get_valid_perms() if perm.create and not perm.permlevel}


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


def _check_searchable(doctypes: list[str]):
	for doctype in doctypes:
		# get_meta raises DoesNotExistError for an unknown doctype
		frappe.get_meta(doctype)
		if not get_doctype_slug(doctype):
			raise frappe.DoesNotExistError(_("{0} does not open in CRM").format(doctype))


def _find_corrected_records(query: str, doctypes: list[str] | None, limit: int):
	"""The rows of the one close spelling the readable record indexes hold, each with
	`corrected_query`; none when that spelling finds no row the user can read."""
	readable = [
		doctype
		for doctype in SEARCH_TYPES
		if (doctypes is None or doctype in doctypes) and frappe.has_permission(doctype, "read")
	]
	correction = get_correction(query, readable)
	if not correction:
		return []
	return [{**row, "corrected_query": correction} for row in _find_records(correction, doctypes, limit)]


def _find_records(query: str, doctypes: list[str] | None = None, limit: int = RECORD_LIMIT):
	"""Rows of the sidebar doctypes, then of the other doctypes that open in CRM."""
	return _search_all(query, doctypes, limit) + _search_other_doctypes(query, doctypes, 2 * limit)


def _search_all(query: str, doctypes: list[str] | None = None, limit: int = RECORD_LIMIT):
	results = []
	for doctype, config in SEARCH_TYPES.items():
		if (doctypes is None or doctype in doctypes) and frappe.has_permission(doctype, "read"):
			candidates = _get_candidates(doctype, query)
			results.extend(_search_doctype(doctype, config, query, candidates, limit))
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


def _search_doctype(
	doctype: str, config: tuple, query: str, candidates: list[str] | None = None, limit: int = RECORD_LIMIT
):
	"""The `limit` newest readable rows with the query in a search field; from `candidates` when given."""
	_route, title_field, search_fields = config
	if candidates is None:
		rows = _get_rows(doctype, config, query, limit=limit)
	else:
		rows = _get_candidate_rows(doctype, config, query, candidates, limit)
	return [
		{
			"doctype": doctype,
			"name": row.name,
			"title": row.get(title_field) or row.name,
			**{field: row.get(field) for field in search_fields},
		}
		for row in rows
	]


def _get_candidate_rows(doctype: str, config: tuple, query: str, candidates: list[str], limit: int):
	rows, start = [], 0
	for end in CANDIDATE_SLICES:
		if len(rows) >= limit or start >= len(candidates):
			break
		rows += _get_rows(doctype, config, query, candidates[start:end], limit=limit - len(rows))
		start = end
	return rows


def _get_rows(
	doctype: str, config: tuple, query: str, names: list[str] | None = None, limit: int = RECORD_LIMIT
):
	_route, title_field, search_fields = config
	return frappe.get_list(
		doctype,
		fields=list(dict.fromkeys(["name", title_field, *search_fields])),
		filters={"name": ("in", names)} if names is not None else None,
		or_filters=[[field, "like", f"%{query}%"] for field in ["name", *search_fields]],
		order_by="modified desc",
		limit_page_length=limit,
	)


def _search_other_doctypes(query: str, doctypes: list[str] | None = None, limit: int = GLOBAL_SEARCH_LIMIT):
	"""Records of the other doctypes that open in CRM, from Frappe's global search index, with
	the whole indexed text in `content`.

	The index holds only the doctypes and fields turned on in Global Search Settings.
	"""
	if len(query) < GLOBAL_SEARCH_MIN_LENGTH:
		return []
	opens = [
		doctype
		for doctype in get_doctype_slugs().values()
		if doctype not in SEARCH_TYPES and (doctypes is None or doctype in doctypes)
	]
	readable = get_readable_global_search_doctypes(opens)
	return [
		{
			"doctype": hit.doctype,
			"name": hit.name,
			"title": hit.title or hit.name,
			"content": hit.content.replace("|||", " "),
		}
		for hit in search_global_index(query, readable, limit)[:limit]
	]


def _with_short_content(row: dict, query: str):
	"""The row with `content` cut to CONTENT_LENGTH characters, from a little before the match."""
	content = row.get("content")
	if content is None or len(content) <= CONTENT_LENGTH:
		return row
	start = max(content.lower().find(query.lower()) - CONTENT_LEAD, 0)
	return {**row, "content": content[start : start + CONTENT_LENGTH]}


def _as_match(row: dict):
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


def _get_recent_with_items(recent: dict) -> tuple[list[dict], list[dict]]:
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
			results.extend(_recent_doctype(doctype, names[: 2 * RECENT_LIMIT]))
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
