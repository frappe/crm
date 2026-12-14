# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

from typing import ClassVar

import frappe
from bs4 import BeautifulSoup
from email_reply_parser import EmailReplyParser
from frappe.search.sqlite_search import SQLiteSearch

from crm.fcrm.sidebar import SIDEBAR, get_site_doctypes

# Indexed even when the sidebar does not say so, such as before migrate adds the Sidebar record.
BUILT_IN_PARENTS = ["CRM Lead", "CRM Deal"]
PARENT_DOCTYPES_CACHE_KEY = "crm_search_parent_doctypes"
SYNC_BATCH_SIZE = 1000
# as long as a full build may run (frappe.search.sqlite_search._enqueue_index_job)
SYNC_TIMEOUT = 2 * 60 * 60 + 10 * 60
QUOTE_SELECTORS = "blockquote, .gmail_quote, .yahoo_quoted"

# Past this many readable records the IN (...) pre-filter gets too large, so hits are
# permission-checked after the search instead.
PREFILTER_LIMIT = 500


class CRMSearch(SQLiteSearch):
	INDEX_NAME = "crm_search.db"

	INDEX_SCHEMA: ClassVar = {
		"metadata_fields": ["parent", "author"],
	}

	INDEXABLE_DOCTYPES: ClassVar = {
		"Comment": {
			"fields": [
				"name",
				"content",
				"modified",
				"comment_type",
				"reference_doctype",
				"reference_name",
				{"author": "comment_email"},
			],
			"filters": {"comment_type": "Comment"},
		},
		"FCRM Note": {
			"fields": [
				"name",
				"title",
				"content",
				"modified",
				"reference_doctype",
				"reference_docname",
				{"author": "owner"},
			],
			"filters": {},
		},
		"Communication": {
			"fields": [
				"name",
				{"title": "subject"},
				"content",
				"modified",
				"communication_type",
				"communication_medium",
				"reference_doctype",
				"reference_name",
				{"author": "sender"},
			],
			"filters": {
				"communication_type": "Communication",
				"communication_medium": "Email",
			},
		},
	}

	# search() can return before get_search_filters() runs, so it needs a resting value.
	is_post_filter_required = False
	scoring_pipeline = None

	def __init__(self, db_name=None):
		self.parent_doctypes = get_parent_doctypes()
		# Each source row is indexed only when its record is of a parent DocType. The base class
		# builds its configs from this, for the build query and for `prepare_document`.
		self.INDEXABLE_DOCTYPES = {
			doctype: {
				**config,
				"filters": {**config["filters"], "reference_doctype": ("in", self.parent_doctypes)},
			}
			for doctype, config in type(self).INDEXABLE_DOCTYPES.items()
		}
		super().__init__(db_name)

	def get_search_filters(self) -> dict:
		parents = self.get_readable_parents()
		self.is_post_filter_required = parents is None
		return {} if parents is None else {"parent": parents}

	def get_readable_parents(self) -> list[str] | None:
		"""Return `parent` keys the user can read, or None when there are too many to pre-filter."""
		parents = []
		# Lead and Deal first: they are the largest, so an overflow stops the loop soonest.
		doctypes = sorted(self.get_readable_doctypes(), key=lambda doctype: doctype not in BUILT_IN_PARENTS)
		for doctype in doctypes:
			# unordered: sorting by `modified` makes the database walk that index past every row
			# the user cannot read
			names = frappe.get_list(doctype, pluck="name", limit=PREFILTER_LIMIT + 1, order_by="")
			if len(names) > PREFILTER_LIMIT:
				return None
			parents.extend(parent_key(doctype, name) for name in names)
		return parents

	def get_readable_doctypes(self) -> list[str]:
		"""The parent DocTypes the user can read."""
		return [doctype for doctype in self.parent_doctypes if frappe.has_permission(doctype, "read")]

	def get_scoring_pipeline(self):
		# The base class rebuilds the pipeline, walking dir(self), for every row it scores.
		if self.scoring_pipeline is None:
			self.scoring_pipeline = super().get_scoring_pipeline()
		return self.scoring_pipeline

	def build_index(self, *args, **kwargs):
		super().build_index(*args, **kwargs)
		# A sidebar change made while a fresh build ran found no index to sync.
		refresh_parent_doctypes()

	def sync_parent_doctypes(self):
		"""Index the activity of parent DocTypes the index lacks, and drop the rows of DocTypes that
		are no longer parents. A parent DocType with no activity is looked up again each time."""
		if not (self.is_search_enabled() and self.index_exists()):
			return

		indexed = self.get_indexed_parent_doctypes()
		for doctype in indexed - set(self.parent_doctypes):
			self.remove_parent_doctype(doctype)
		for doctype in set(self.parent_doctypes) - indexed:
			self.index_parent_doctype(doctype)

	def get_indexed_parent_doctypes(self) -> set[str]:
		rows = self.sql(
			"SELECT DISTINCT substr(parent, 1, instr(parent, ':') - 1) FROM search_fts", read_only=True
		)
		return {row[0] for row in rows}

	def remove_parent_doctype(self, doctype: str):
		prefix = parent_key(doctype, "")
		self.sql("DELETE FROM search_fts WHERE substr(parent, 1, ?) = ?", (len(prefix), prefix), commit=True)

	def index_parent_doctype(self, doctype: str):
		for source, config in self.doc_configs.items():
			filters = {**config["filters"], "reference_doctype": doctype}
			names = frappe.get_all(source, filters=filters, pluck="name")
			for start in range(0, len(names), SYNC_BATCH_SIZE):
				self.index_documents_by_name(source, names[start : start + SYNC_BATCH_SIZE])

	def prepare_document(self, doc):
		# The index queue loads documents by name, so the configured filters are not applied there.
		config = self.doc_configs.get(doc.doctype)
		if not config or not matches_filters(doc, config["filters"]):
			return None

		document = super().prepare_document(doc)
		if not document:
			return None

		reference_name = doc.reference_docname if doc.doctype == "FCRM Note" else doc.reference_name
		document["parent"] = parent_key(doc.reference_doctype, reference_name)

		# Index only the new text of an email, so a phrase matches the email that said it
		# and not every later reply that quotes it.
		if doc.doctype == "Communication":
			document["content"] = self._process_content(strip_quoted_reply(doc.content))
		return document

	def index_doc(self, doctype, docname):
		try:
			super().index_doc(doctype, docname)
		except Exception:
			frappe.log_error(title=f"CRM search: failed to index {doctype} {docname}")

	def remove_doc(self, doctype, docname):
		try:
			super().remove_doc(doctype, docname)
		except Exception:
			frappe.log_error(title=f"CRM search: failed to remove {doctype} {docname}")


def get_parent_doctypes() -> list[str]:
	"""DocTypes whose comments, notes and emails the index holds: Lead, Deal and every DocType the
	site's CRM sidebar names (shipped rows and the site's layer, hidden rows too)."""
	return frappe.cache.get_value(PARENT_DOCTYPES_CACHE_KEY, generator=find_parent_doctypes)


def find_parent_doctypes() -> list[str]:
	doctypes = {*BUILT_IN_PARENTS, *get_site_doctypes()}
	return frappe.get_all(
		"DocType",
		filters={"name": ("in", list(doctypes)), "istable": 0, "issingle": 0, "is_virtual": 0},
		pluck="name",
		order_by="name asc",
	)


def on_sidebar_layer_change(doc, method=None):
	"""`Custom Sidebar` hook: the site's layer of CRM's sidebar decides what the index covers."""
	if doc.sidebar == SIDEBAR and not doc.user:
		refresh_parent_doctypes()


def on_doctype_change(doc, method=None, old_name=None, *args):
	"""`DocType` hook: a deleted or renamed parent DocType leaves the parent DocTypes."""
	if {doc.name, old_name} & set(get_parent_doctypes()):
		refresh_parent_doctypes()


def refresh_parent_doctypes():
	"""Forget the cached parent DocTypes once the change commits, then sync the index in the
	background. Also runs after migrate, which may change the shipped sidebar."""
	frappe.db.after_commit.add(clear_parent_doctypes_cache)
	frappe.enqueue(
		"crm.search_sqlite.sync_parent_doctypes",
		queue="long",
		job_id="crm_search_sync_parent_doctypes",
		deduplicate=True,
		enqueue_after_commit=True,
		timeout=SYNC_TIMEOUT,
	)


def clear_parent_doctypes_cache():
	frappe.cache.delete_value(PARENT_DOCTYPES_CACHE_KEY)


def sync_parent_doctypes():
	"""Background job: sync the index to the parent DocTypes, read fresh. A change that commits
	while it runs is deduplicated into this job, so it reads again until the set holds still."""
	synced = None
	while (doctypes := read_parent_doctypes()) != synced:
		CRMSearch().sync_parent_doctypes()
		synced = doctypes


def read_parent_doctypes() -> list[str]:
	# a new transaction sees the sidebar changes committed since the last read
	frappe.db.rollback()
	doctypes = find_parent_doctypes()
	frappe.cache.set_value(PARENT_DOCTYPES_CACHE_KEY, doctypes)
	return doctypes


def parent_key(doctype: str, name: str) -> str:
	return f"{doctype}:{name}"


def strip_quoted_reply(html: str) -> str:
	soup = BeautifulSoup(html, "html.parser")
	for quote in soup.select(QUOTE_SELECTORS):
		quote.decompose()
	return EmailReplyParser.parse_reply(soup.get_text("\n"))


def matches_filters(doc, filters: dict) -> bool:
	for field, value in filters.items():
		actual = doc.get(field)
		if isinstance(value, tuple):
			if actual not in value[1]:
				return False
		elif actual != value:
			return False
	return True
