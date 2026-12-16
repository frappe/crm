from collections import defaultdict

import frappe
from frappe.desk.doctype.global_search_settings.global_search_settings import (
	get_doctypes_for_global_search,
)
from frappe.permissions import get_role_permissions
from frappe.query_builder.functions import Lower, Match
from frappe.share import get_shared_doctypes
from frappe.utils.global_search import sort_search_results


def get_readable_global_search_doctypes(doctypes: list[str]) -> list[str]:
	"""The doctypes of Global Search Settings among `doctypes` that the user can read, in the
	settings' priority order. As `frappe.utils.global_search.search`, a doctype marked "User
	Cannot Search" (read_only) is left out."""
	allowed = set(doctypes)
	shared = set(get_shared_doctypes())
	return [
		doctype
		for doctype in get_doctypes_for_global_search()
		if doctype in allowed
		and not frappe.get_meta(doctype).read_only
		and (doctype in shared or get_role_permissions(doctype).get("read"))
	]


def search_global_index(text: str, doctypes: list[str], limit: int) -> list[frappe._dict]:
	"""Hits of `doctypes` in Frappe's global search index that the user can read, best first.

	The query and order are those of `frappe.utils.global_search.search`, but a hit is not loaded:
	one permission-checked `get_list` per doctype keeps the readable hits and reads their titles.
	Only a doctype with a `has_permission` hook has its readable hits checked one by one.
	Each hit has `doctype`, `name`, `title` and `content`.
	"""
	if not doctypes:
		return []
	hits = [hit for hit in get_index_hits(text, doctypes, limit) if hit.rank > 0]
	hits = sort_search_results(hits, doctypes, text)
	titles = get_readable_titles(hits)
	return [
		frappe._dict(hit, title=titles[(hit.doctype, hit.name)])
		for hit in hits
		if (hit.doctype, hit.name) in titles
	]


def get_index_hits(text: str, doctypes: list[str], limit: int) -> list[frappe._dict]:
	hits = []
	for word in {word.strip() for word in text.split("&")} - {""}:
		table = frappe.qb.Table("__global_search")
		rank = Match(table.content).Against(word)
		query = (
			frappe.qb.from_(table)
			.select(table.doctype, table.name, table.content, rank.as_("rank"))
			.where(rank)
			.where(table.doctype.isin(doctypes))
			.orderby(Lower(table.name) == word.lower(), order=frappe.qb.desc)
			.orderby("rank", order=frappe.qb.desc)
			.limit(limit)
		)
		hits.extend(query.run(as_dict=True))
	return hits


def get_readable_titles(hits: list[frappe._dict]) -> dict[tuple[str, str], str | None]:
	"""(doctype, name) of each hit the user can read, mapped to its title-field value."""
	names = defaultdict(set)
	for hit in hits:
		names[hit.doctype].add(hit.name)
	titles = {}
	for doctype, doctype_names in names.items():
		title_field = get_title_column(doctype)
		rows = frappe.get_list(
			doctype,
			filters={"name": ("in", list(doctype_names))},
			fields=list(dict.fromkeys(["name", title_field])),
			limit=len(doctype_names),
		)
		if has_permission_hook(doctype):
			rows = [row for row in rows if is_hit_readable(doctype, row.name)]
		titles.update({(doctype, row.name): row.get(title_field) for row in rows})
	return titles


def is_hit_readable(doctype: str, name: str) -> bool:
	return frappe.has_permission(doctype, "read", doc=name)


def has_permission_hook(doctype: str) -> bool:
	"""True when an app's `has_permission` hook can deny a document `get_list` returned."""
	hooks = frappe.get_hooks("has_permission")
	return bool(hooks.get(doctype) or hooks.get("*"))


def get_title_column(doctype: str) -> str:
	"""The doctype's title field when it is a table column, else `name`."""
	meta = frappe.get_meta(doctype)
	return meta.title_field if meta.title_field in meta.get_valid_columns() else "name"
