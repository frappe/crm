import sqlite3

import frappe
from frappe import _
from frappe.search.sqlite_search import SQLiteSearchIndexMissingError

from crm.api.generic_pages import get_doctype_slug, get_doctype_slugs
from crm.global_search import get_readable_global_search_doctypes, search_global_index
from crm.record_correction import get_correction
from crm.record_search import RECORD_SEARCHES, SEARCH_TYPES, can_serve, get_row_fields

RECORD_MIN_LENGTH = 2
RECORD_LIMIT = 5
MAX_RECORD_LIMIT = 20
# one query on Frappe's global search index finds records of every other doctype
GLOBAL_SEARCH_LIMIT = 10
# a global search hit's indexed text, cut around the match
CONTENT_LENGTH = 200
CONTENT_LEAD = 40
GLOBAL_SEARCH_MIN_LENGTH = 3

# The record index hands frappe.get_list a doctype's matches, newest first, in growing slices
# until `limit` rows are readable. Past the last slice the text is common: LIKE finds them sooner.
CANDIDATE_SLICES = (50, 250, 1000)


def check_searchable(doctypes: list[str]):
	for doctype in doctypes:
		# get_meta raises DoesNotExistError for an unknown doctype
		frappe.get_meta(doctype)
		if not get_doctype_slug(doctype):
			raise frappe.DoesNotExistError(_("{0} does not open in CRM").format(doctype))


def find_corrected_records(query: str, doctypes: list[str] | None, limit: int):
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
	return [{**row, "corrected_query": correction} for row in find_records(correction, doctypes, limit)]


def find_records(query: str, doctypes: list[str] | None = None, limit: int = RECORD_LIMIT):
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
	title_field = config[1]
	if candidates is None:
		rows = _get_rows(doctype, config, query, limit=limit)
	else:
		rows = _get_candidate_rows(doctype, config, query, candidates, limit)
	return [
		{
			"doctype": doctype,
			"name": row.name,
			"title": row.get(title_field) or row.name,
			**{field: row.get(field) for field in get_row_fields(doctype)},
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
		fields=list(dict.fromkeys(["name", title_field, *get_row_fields(doctype)])),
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


def with_short_content(row: dict, query: str):
	"""The row with `content` cut to CONTENT_LENGTH characters, from a little before the match."""
	content = row.get("content")
	if content is None or len(content) <= CONTENT_LENGTH:
		return row
	start = max(content.lower().find(query.lower()) - CONTENT_LEAD, 0)
	return {**row, "content": content[start : start + CONTENT_LENGTH]}


def get_titled_records(doctype: str, names: list[str]):
	if not names:
		return []
	title_field = _title_field(doctype)
	fields = list(dict.fromkeys(["name", title_field]))
	rows = frappe.get_list(doctype, fields=fields, filters={"name": ["in", names]})
	by_name = {row.name: row for row in rows}
	return [_record(by_name[name], doctype, title_field) for name in names if name in by_name]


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
