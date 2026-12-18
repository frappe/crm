import frappe
from frappe import _
from frappe.query_builder import Order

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


class InboxQuery:
	"""Matched items that the session user can read, newest message first, then by name."""

	def __init__(
		self,
		folder: str | None = None,
		scope: str = "all",
		user: str | None = None,
		channel: str | None = None,
	):
		self.folder = folder
		self.scope = scope
		self.user = user
		self.channel = channel
		self.table = frappe.qb.DocType(ITEM)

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
		return rows

	def get_row(self, name: str) -> dict:
		"""One item; missing and unreadable look the same, so a name tells nothing."""
		rows = self.get_query().where(self.table.name == name).run(as_dict=True)
		if not rows:
			frappe.throw(_("Inbox item {0} not found").format(name), frappe.DoesNotExistError)
		add_titles(rows)
		return rows[0]

	def get_query(self):
		query = (
			frappe.qb.from_(self.table)
			.select(*(self.table[field] for field in ITEM_FIELDS))
			.where(self.get_readable_condition())
		)
		if self.folder:
			query = query.where(self.table.status == FOLDER_STATUS[self.folder])
		if (scope := self.get_scope_condition()) is not None:
			query = query.where(scope)
		if self.channel:
			query = query.where(self.table.last_channel == self.channel)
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
