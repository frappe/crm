from collections import defaultdict

import frappe
from frappe.search.sqlite_search import SQLiteSearchIndexMissingError

from crm.api.search.records import get_titled_records
from crm.search_sqlite import CRMSearch

ACTIVITY_LIMIT = 5
# The activity index matches only whole words under 4 characters, so 2 find next to nothing.
ACTIVITY_MIN_LENGTH = 3


def find_activity(query: str):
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
		for record in get_titled_records(doctype, doctype_names)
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
