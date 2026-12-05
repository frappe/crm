from dataclasses import dataclass

import frappe
from frappe.query_builder import DocType
from frappe.query_builder.functions import Coalesce, Count, Function, Max
from frappe.utils import add_days, now_datetime
from pypika.terms import ExistsCriterion, Term

OPEN_TYPES = ("Open", "Ongoing", "On Hold")
TIMELINE_COMMENT_TYPES = ("Comment", "Attachment", "Attachment Removed")
RECORD_FIELDS = {
	"CRM Deal": ["name", "organization", "status", "deal_value", "deal_owner"],
	"CRM Lead": ["name", "lead_name", "organization", "status", "lead_owner"],
}


class InactiveRecords:
	"""Open deals or leads the user can read with no timeline activity since a cutoff.

	Filtering, counting, ordering and paging all run in SQL: one correlated NOT EXISTS per
	timeline source, the same sources `crm.api.activities.get_activities` reads.
	"""

	def __init__(self, doctype: str, days: int, min_deal_value: float | None = None):
		self.doctype = doctype
		self.table = DocType(doctype)
		self.cutoff = add_days(now_datetime(), -days)
		self.min_deal_value = min_deal_value

	def count(self) -> int:
		matching = self.filtered(frappe.qb.get_query(self.doctype, fields=["name"], ignore_permissions=False))
		return frappe.qb.from_(matching.as_("inactive")).select(Count("*")).run()[0][0]

	def page(self, limit: int, start: int) -> list[dict]:
		"""The page's rows, oldest last activity first, each with `last_activity`."""
		query = frappe.qb.get_query(
			self.doctype, fields=RECORD_FIELDS[self.doctype], ignore_permissions=False
		)
		last = self.last_activity()
		query = self.filtered(query.select(last.as_("last_activity")))
		return query.orderby(last).orderby(self.table.name).limit(limit).offset(start).run(as_dict=True)

	def filtered(self, query):
		"""Open records created before the cutoff with no activity since it."""
		table = self.table
		status = DocType(f"{self.doctype} Status")
		open_statuses = frappe.qb.from_(status).select(status.name).where(status.type.isin(OPEN_TYPES))
		query = query.where(table.status.isin(open_statuses)).where(table.creation < self.cutoff)
		if self.doctype == "CRM Lead":
			query = query.where(table.converted == 0)
		elif self.min_deal_value is not None:
			query = query.where(table.deal_value > self.min_deal_value)
		for source in self.sources():
			query = query.where(source.activity_since(self.cutoff).negate())
		return query

	def last_activity(self) -> Term:
		"""The latest timeline time: creation, or the newest row of any source."""
		creation = self.table.creation
		return Function("GREATEST", creation, *(Coalesce(s.latest(), creation) for s in self.sources()))

	def sources(self) -> list["TimelineSource"]:
		sources = timeline_sources("CRM Deal" if self.doctype == "CRM Deal" else "CRM Lead", self.table.name)
		if self.doctype == "CRM Deal":
			sources += timeline_sources("CRM Lead", self.table.lead)
		return sources


@dataclass
class TimelineSource:
	"""Rows of one table that belong to a record's timeline, matched to an outer column."""

	query: object
	times: tuple

	def activity_since(self, cutoff) -> ExistsCriterion:
		after = self.times[0] >= cutoff
		for time in self.times[1:]:
			after = after | (time >= cutoff)
		return ExistsCriterion(self.query.select(1).where(after))

	def latest(self):
		times = self.times
		newest = times[0] if len(times) == 1 else Function("GREATEST", times[0], Coalesce(times[1], times[0]))
		return self.query.select(Max(newest))


def timeline_sources(doctype: str, record) -> list[TimelineSource]:
	"""The timeline tables of `doctype`, each correlated to the outer column `record`."""
	version, comment, communication = DocType("Version"), DocType("Comment"), DocType("Communication")
	call, link, note, task, file = (
		DocType("CRM Call Log"),
		DocType("Dynamic Link"),
		DocType("FCRM Note"),
		DocType("CRM Task"),
		DocType("File"),
	)
	sources = [
		source(version, (version.ref_doctype == doctype) & (version.docname == record), version.creation),
		source(
			comment,
			(comment.reference_doctype == doctype)
			& (comment.reference_name == record)
			& comment.comment_type.isin(TIMELINE_COMMENT_TYPES),
			comment.creation,
		),
		source(
			communication,
			(communication.reference_doctype == doctype) & (communication.reference_name == record),
			communication.creation,
			communication.communication_date,
		),
		source(call, call.reference_docname == record, call.creation),
		TimelineSource(
			frappe.qb.from_(link)
			.join(call)
			.on(call.name == link.parent)
			.where(
				(link.parenttype == "CRM Call Log")
				& (link.link_doctype == doctype)
				& (link.link_name == record)
			),
			(call.creation,),
		),
		source(note, (note.reference_doctype == doctype) & (note.reference_docname == record), note.creation),
		source(
			task,
			(task.reference_doctype == doctype) & (task.reference_docname == record),
			task.creation,
			task.modified,
		),
		source(
			file, (file.attached_to_doctype == doctype) & (file.attached_to_name == record), file.creation
		),
	]
	if frappe.db.exists("DocType", "WhatsApp Message"):
		message = DocType("WhatsApp Message")
		sources.append(
			source(
				message,
				(message.reference_doctype == doctype) & (message.reference_name == record),
				message.creation,
			)
		)
	return sources


def source(table, condition, *times) -> TimelineSource:
	return TimelineSource(frappe.qb.from_(table).where(condition), times)
