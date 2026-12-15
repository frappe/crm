# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import os
import sqlite3
import unicodedata
from typing import ClassVar

import frappe
from frappe.search.sqlite_search import SQLiteSearch
from frappe.utils import get_datetime

# Searched directly: the doctypes in CRM's sidebar, as (route, title field, search fields).
# `route` only fills the deprecated `route` keys; clients open records by doctype and name.
SEARCH_TYPES = {
	"CRM Lead": ("Lead", "lead_name", ["lead_name", "organization", "email", "mobile_no"]),
	"CRM Deal": ("Deal", "organization", ["organization", "email", "mobile_no"]),
	"Contact": ("Contact", "full_name", ["full_name", "email_id", "mobile_no"]),
	"CRM Organization": ("Organization", "organization_name", ["organization_name", "website"]),
}
# Fields a row shows but the search does not look in.
ROW_FIELDS = {"Contact": ["company_name"]}

# A trigram index finds only text of 3 or more characters.
MIN_QUERY_LENGTH = 3
# LIKE reads these as wildcards or escapes, so an index match would differ from it.
LIKE_SPECIAL_CHARACTERS = ("%", "_", "\\")
# Typed text never holds a line break, so no match spans two fields.
FIELD_SEPARATOR = "\n"
# The trigram tokenizer came with this version.
MIN_SQLITE_VERSION = (3, 34, 0)
# Listing an index's trigrams reads all of it (about 160 ms for 130,000 leads), so the list is
# cached: a word first saved within this time may not be offered as a correction yet.
TRIGRAMS_CACHE_SECONDS = 3600


def get_indexable_doctypes(doctype: str) -> dict:
	"""The base class needs a `content` field; prepare_document joins name and the search fields."""
	return {doctype: {"fields": [{"content": "name"}, *SEARCH_TYPES[doctype][2], "modified"]}}


def get_row_fields(doctype: str) -> list[str]:
	"""A row's fields after doctype, name and title: the searched fields, then ROW_FIELDS."""
	return [*SEARCH_TYPES[doctype][2], *ROW_FIELDS.get(doctype, [])]


class CRMRecordSearch(SQLiteSearch):
	"""Trigram index of one SEARCH_TYPES doctype's name and search fields, in a file of its own:
	one index for all of them reads every doctype's matches to find one doctype's.

	It gives the command palette candidate names for a substring, newest first. The palette reads
	the rows with frappe.get_list, which checks permissions and the match again.
	"""

	INDEX_SCHEMA: ClassVar = {
		"text_fields": ["content"],
		"metadata_fields": ["modified"],
		"tokenizer": "trigram",
	}
	BUILD_VOCABULARY = False

	def is_search_enabled(self):
		return sqlite3.sqlite_version_info >= MIN_SQLITE_VERSION

	def _set_pragmas(self, cursor, is_read=False):
		super()._set_pragmas(cursor, is_read)
		# A rebuild restores what a power cut loses; the fsyncs cost every save about 20 ms.
		cursor.execute("PRAGMA synchronous = OFF")

	def get_search_filters(self):
		"""Unused: callers check permissions with frappe.get_list."""
		return {}

	def get_candidates(self, query: str, limit: int) -> list[str] | None:
		"""Return the names whose text holds the query, newest first. None when the index is not
		built yet, or past `limit` matches: text that common is found sooner by LIKE."""
		# connecting to a missing file would create it
		if not (self.is_search_enabled() and os.path.exists(self.db_path)):
			return None
		phrase = as_phrase(fold(query))
		return self._with_connection(
			lambda cursor: self.read_candidates(cursor, phrase, limit), read_only=True
		)

	def read_candidates(self, cursor, phrase: str, limit: int) -> list[str] | None:
		if is_unfinished(cursor):
			return None
		# rowids come from the index alone; reading each row for `modified` costs more
		count = cursor.execute(
			"SELECT count(*) FROM (SELECT rowid FROM search_fts WHERE search_fts MATCH ? LIMIT ?)",
			(phrase, limit + 1),
		).fetchone()[0]
		if count > limit:
			return None
		rows = cursor.execute(
			"SELECT name FROM search_fts WHERE search_fts MATCH ? ORDER BY modified DESC", (phrase,)
		).fetchall()
		return [row["name"] for row in rows]

	def get_trigram_counts(self) -> dict[str, int] | None:
		"""Each trigram the index holds, with the number of records that hold it; None when the
		index is not built yet."""
		if not (self.is_search_enabled() and os.path.exists(self.db_path)):
			return None
		counts = frappe.cache.get_value(self.trigrams_cache_key)
		if counts is None:
			# not read only: the vocabulary is a temp table, which a query_only connection cannot make
			counts = self._with_connection(read_trigram_counts)
			if counts is not None:
				frappe.cache.set_value(self.trigrams_cache_key, counts, expires_in_sec=TRIGRAMS_CACHE_SECONDS)
		return counts

	@property
	def trigrams_cache_key(self) -> str:
		return f"crm_record_trigrams:{self.INDEX_NAME}"

	def count_matches(self, texts: list[str], cap: int) -> dict[str, int]:
		"""The number of records that hold each text, up to `cap`; texts no record holds are left out."""

		def count(cursor):
			query = "SELECT count(*) FROM (SELECT rowid FROM search_fts WHERE search_fts MATCH ? LIMIT ?)"
			counts = {text: cursor.execute(query, (as_phrase(text), cap)).fetchone()[0] for text in texts}
			return {text: number for text, number in counts.items() if number}

		return self._with_connection(count, read_only=True)

	def prepare_document(self, doc):
		if doc.doctype not in self.doc_configs:
			return None

		values = [doc.get(field) for field in ["name", *SEARCH_TYPES[doc.doctype][2]]]
		return {
			"id": f"{doc.doctype}:{doc.name}",
			"doctype": doc.doctype,
			"name": doc.name,
			"content": fold(FIELD_SEPARATOR.join(str(value) for value in values if value)),
			"modified": get_datetime(doc.modified).timestamp(),
		}

	def index_doc(self, doctype, docname):
		"""Index the record now, as this transaction sees it, instead of queueing it."""
		self.index_documents_by_name(doctype, [docname])
		self.refresh_after_rollback(doctype, docname)

	def remove_doc(self, doctype, docname):
		super().remove_doc(doctype, docname)
		self.refresh_after_rollback(doctype, docname)

	def refresh_after_rollback(self, doctype: str, docname: str):
		frappe.db.after_rollback.add(lambda: self.refresh_doc(doctype, docname))

	def refresh_doc(self, doctype: str, docname: str):
		"""Index the record as the database holds it, or drop it when it is gone."""
		if not self.index_exists():
			return
		if frappe.db.exists(doctype, docname):
			self.index_documents_by_name(doctype, [docname])
		else:
			super().remove_doc(doctype, docname)


class CRMLeadSearch(CRMRecordSearch):
	INDEX_NAME = "crm_records_lead.db"
	INDEXABLE_DOCTYPES: ClassVar = get_indexable_doctypes("CRM Lead")


class CRMDealSearch(CRMRecordSearch):
	INDEX_NAME = "crm_records_deal.db"
	INDEXABLE_DOCTYPES: ClassVar = get_indexable_doctypes("CRM Deal")


class CRMContactSearch(CRMRecordSearch):
	INDEX_NAME = "crm_records_contact.db"
	INDEXABLE_DOCTYPES: ClassVar = get_indexable_doctypes("Contact")


class CRMOrganizationSearch(CRMRecordSearch):
	INDEX_NAME = "crm_records_organization.db"
	INDEXABLE_DOCTYPES: ClassVar = get_indexable_doctypes("CRM Organization")


RECORD_SEARCHES: dict[str, type[CRMRecordSearch]] = {
	"CRM Lead": CRMLeadSearch,
	"CRM Deal": CRMDealSearch,
	"Contact": CRMContactSearch,
	"CRM Organization": CRMOrganizationSearch,
}


def can_serve(query: str) -> bool:
	"""Whether an index match equals a LIKE '%query%' match for this text."""
	return len(query) >= MIN_QUERY_LENGTH and not any(char in query for char in LIKE_SPECIAL_CHARACTERS)


def fold(text: str) -> str:
	"""Text without case or accents, as the database's collation compares it: the index must
	find every row LIKE would, and LIKE checks the candidates again."""
	decomposed = unicodedata.normalize("NFKD", text.casefold())
	return "".join(char for char in decomposed if not unicodedata.combining(char))


def is_unfinished(cursor) -> bool:
	return bool(
		cursor.execute(
			"SELECT count(*) FROM search_index_progress WHERE is_complete = 0 OR vocabulary_built = 0"
		).fetchone()[0]
	)


def read_trigram_counts(cursor) -> dict[str, int] | None:
	if is_unfinished(cursor):
		return None
	cursor.execute("CREATE VIRTUAL TABLE IF NOT EXISTS temp.trigrams USING fts5vocab(main, search_fts, row)")
	return {row[0]: row[1] for row in cursor.execute("SELECT term, doc FROM temp.trigrams")}


def as_phrase(query: str) -> str:
	return '"{}"'.format(query.replace('"', '""'))


def on_rename(doc, method=None, old_name=None, new_name=None, merge=False):
	"""`after_rename` hook of the SEARCH_TYPES doctypes: renames skip `on_update`."""
	search = RECORD_SEARCHES[doc.doctype]()
	if not (search.is_search_enabled() and search.index_exists()):
		return
	try:
		search.remove_doc(doc.doctype, old_name)
		search.index_doc(doc.doctype, new_name)
	except Exception:
		frappe.log_error(title=f"CRM record search: failed to rename {doc.doctype} {old_name}")
