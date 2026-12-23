import re

import frappe
from frappe import _
from frappe.query_builder import Criterion, Order
from frappe.query_builder.functions import Concat, Count

from crm.api.inbox.writers import ITEM, RECORD_DOCTYPES

FOLDER_STATUS = {"Inbox": "Open", "Snoozed": "Snoozed", "Done": "Done"}
ITEM_FIELDS = (
	"name",
	"user",
	"reference_doctype",
	"reference_name",
	"status",
	"snoozed_until",
	"until_reply",
	"is_read",
	"last_message_at",
	"last_channel",
	"last_preview",
	"last_source_doctype",
	"last_source_name",
	"sender",
	"sender_name",
)
MAX_PAGE_LENGTH = 100
# the rule of threadSubject in frontend/src/utils/inbox.js: keep the two in step
REPLY_PREFIX = re.compile(r"^\s*((re|fwd?|aw|sv)\s*(\[\d+\])?\s*:\s*)+", re.IGNORECASE)
# the emails a record's timeline shows (Frappe's _get_communications)
EMAIL_TYPES = ("Communication", "Automated Message")


class InboxQuery:
	"""Matched items that the session user can read, newest message first, then by name."""

	def __init__(
		self,
		folder: str | None = None,
		scope: str = "all",
		user: str | None = None,
		channel: str | None = None,
		unread: bool = False,
		readable=None,
	):
		self.folder = folder
		self.scope = scope
		self.user = user
		self.channel = channel
		self.unread = unread
		self.table = frappe.qb.DocType(ITEM)
		# several queries of one request can share the permission check
		self.readable = readable or self.get_readable_condition()

	def get_rows(self, start: int, page_length: int) -> list[dict]:
		check_page_length(page_length)
		query = (
			self.get_query()
			# name breaks ties, so a page never skips or repeats an item with the same time
			.orderby(self.table.last_message_at, order=Order.desc)
			.orderby(self.table.name, order=Order.desc)
			.limit(page_length)
			.offset(max(start, 0))
		)
		rows = query.run(as_dict=True)
		add_titles(rows)
		add_email_counts(rows)
		return rows

	def get_row(self, name: str) -> dict:
		"""One item; missing and unreadable look the same, so a name tells nothing."""
		rows = self.get_query().where(self.table.name == name).run(as_dict=True)
		if not rows:
			frappe.throw(_("Inbox item {0} not found").format(name), frappe.DoesNotExistError)
		add_titles(rows)
		add_email_counts(rows)
		return rows[0]

	def get_count(self) -> int:
		"""Records, not items: in "all" a record held by two users is one row of the list."""
		record = Concat(self.table.reference_doctype, "/", self.table.reference_name)
		return self.get_query(Count(record).distinct()).run()[0][0]

	def get_query(self, *fields):
		query = (
			frappe.qb.from_(self.table)
			.select(*(fields or (self.table[field] for field in ITEM_FIELDS)))
			.where(self.readable)
		)
		if self.folder:
			query = query.where(self.table.status == FOLDER_STATUS[self.folder])
		if (scope := self.get_scope_condition()) is not None:
			query = query.where(scope)
		if self.channel:
			query = query.where(self.table.last_channel == self.channel)
		if self.unread:
			query = query.where(self.table.is_read == 0)
		return query

	def get_scope_condition(self):
		if self.scope == "me":
			return self.table.user == frappe.session.user
		if self.scope == "unassigned":
			return self.table.user.isnull()
		if self.scope == "user":
			if not self.user:
				frappe.throw(_("Pick a user to see their Inbox"))
			return self.table.user == self.user
		return None

	def get_readable_condition(self):
		"""An item shows only when the user can read its lead or deal (CRM's permission query)."""
		conditions = [
			(self.table.reference_doctype == doctype)
			& self.table.reference_name.isin(readable_names(doctype))
			for doctype in RECORD_DOCTYPES
			if frappe.has_permission(doctype, "read")
		]
		if not conditions:
			raise frappe.PermissionError(_("You cannot read leads or deals"))
		condition = conditions[0]
		for other in conditions[1:]:
			condition |= other
		return condition


def check_page_length(page_length: int):
	if page_length < 1 or page_length > MAX_PAGE_LENGTH:
		frappe.throw(_("page_length must be between 1 and {0}").format(MAX_PAGE_LENGTH))


def readable_names(doctype: str):
	return frappe.qb.get_query(doctype, fields=["name"], ignore_permissions=False)


def add_titles(rows: list[dict]):
	"""Each row's `title`: the lead's name, or the deal's organization or lead name."""
	for doctype in RECORD_DOCTYPES:
		names = [row.reference_name for row in rows if row.reference_doctype == doctype]
		if not names:
			continue
		titles = get_titles(doctype, names)
		for row in rows:
			if row.reference_doctype == doctype:
				row.title = titles.get(row.reference_name) or row.reference_name


def get_titles(doctype: str, names: list[str]) -> dict[str, str]:
	fields = ["name", "lead_name"] if doctype == "CRM Lead" else ["name", "organization", "lead_name"]
	records = frappe.get_all(doctype, filters={"name": ("in", names)}, fields=fields)
	return {record.name: record.get("organization") or record.lead_name for record in records}


def add_email_counts(rows: list[dict]):
	"""Each row's `email_count`: the emails in its latest email's thread, as the pane groups them.

	0 when the latest message is a WhatsApp message or a call. A deal's thread takes in the
	emails of the lead it came from, as its timeline does, when the user can read that lead.
	Only emails whose reference is the record count, not ones added through a timeline link.
	"""
	latest = {}
	for row in rows:
		row.email_count = 0
		# each holder of a record has a row with the same latest message
		if row.last_channel == "Email" and row.last_source_doctype == "Communication":
			latest.setdefault(row.last_source_name, []).append(row)
	if not latest:
		return
	table = frappe.qb.DocType("Communication")
	subjects = dict(
		frappe.qb.from_(table).select(table.name, table.subject).where(table.name.isin(list(latest))).run()
	)
	threads = {}
	for name, holder_rows in latest.items():
		if name in subjects:
			thread = get_record_thread(holder_rows[0], subjects[name])
			threads.setdefault(thread, []).extend(holder_rows)
	for thread, count in count_thread_emails(list(threads)).items():
		for row in threads[thread]:
			row.email_count = count


def get_record_thread(row: dict, subject: str | None) -> tuple[str, str, str]:
	return (row.reference_doctype, row.reference_name, thread_subject(subject).lower())


def count_thread_emails(threads: list[tuple[str, str, str]]) -> dict[tuple, int]:
	"""Emails per (doctype, name, lowercase thread subject), in one query.

	The query counts each record's emails per stored subject; the thread rule then runs in Python,
	so a % or _ in a subject needs no escape and a record's distinct subjects bound the rows.
	"""
	leads = get_source_leads([name for doctype, name, _subject in threads if doctype == "CRM Deal"])
	owners = {}
	for thread in threads:
		doctype, name, subject = thread
		records = [(doctype, name)] + ([("CRM Lead", leads[name])] if name in leads else [])
		for record in records:
			owners.setdefault((*record, subject), []).append(thread)
	counts = dict.fromkeys(threads, 0)
	for doctype, name, subject, emails in get_subject_counts({owner[:2] for owner in owners}):
		for thread in owners.get((doctype, name, thread_subject(subject).lower()), []):
			counts[thread] += emails
	return counts


def get_subject_counts(records: set[tuple[str, str]]) -> list[tuple[str, str, str | None, int]]:
	"""(doctype, name, subject, emails) for each subject on each record.

	The database groups by its own collation, so subjects that differ only in accents fall in one
	group: a rare miscount the thread rule cannot see.
	"""
	table = frappe.qb.DocType("Communication")
	names = {}
	for doctype, name in records:
		names.setdefault(doctype, []).append(name)
	# flat, one where(): pypika copies and walks the whole condition tree on each call
	on_records = Criterion.any(
		(table.reference_doctype == doctype) & table.reference_name.isin(names[doctype]) for doctype in names
	)
	return (
		frappe.qb.from_(table)
		.select(table.reference_doctype, table.reference_name, table.subject, Count("*"))
		.where(table.communication_type.isin(EMAIL_TYPES) & on_records)
		.groupby(table.reference_doctype, table.reference_name, table.subject)
		.run()
	)


def get_source_leads(deals: list[str]) -> dict[str, str]:
	"""The lead each deal came from, for the leads the user can read."""
	if not deals or not frappe.has_permission("CRM Lead", "read"):
		return {}
	deal = frappe.qb.DocType("CRM Deal")
	query = (
		frappe.qb.from_(deal)
		.select(deal.name, deal.lead)
		.where(deal.name.isin(deals))
		.where(deal.lead.isin(readable_names("CRM Lead")))
	)
	return dict(query.run())


def thread_subject(subject: str | None) -> str:
	"""An email's subject without its Re: and Fwd: prefixes: the thread it belongs to."""
	return REPLY_PREFIX.sub("", subject or "", count=1).strip()
