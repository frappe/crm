import calendar
from datetime import date, timedelta

import frappe
from frappe import _
from frappe.query_builder import functions
from frappe.query_builder.custom import Month, Quarter, Year
from frappe.utils import formatdate

DATE_UNITS = ("day", "week", "month", "quarter", "year")
# a Monday, so week buckets start on Mondays; dates after it give positive day numbers
EPOCH = date(1900, 1, 1)


class DateBucket:
	"""A day, week, month, quarter or year that groups Date and Datetime values.

	The database gives each value one whole number, `key`, that sorts the buckets oldest first.
	"""

	def __init__(self, unit, key):
		self.unit = unit
		self.key = int(key)

	@staticmethod
	def get_key_term(term, unit):
		"""The query term that gives a date's bucket key."""
		if unit == "year":
			return Year(term)
		if unit == "quarter":
			return Year(term) * 4 + Quarter(term) - 1
		if unit == "month":
			return Year(term) * 12 + Month(term) - 1
		days = functions.DateDiff(term, EPOCH.isoformat())
		if unit == "day":
			return days
		# SQLite divides whole numbers as whole numbers; the others need FLOOR
		return days / 7 if frappe.db.db_type == "sqlite" else functions.Floor(days / 7)

	@property
	def from_date(self):
		if self.unit == "year":
			return date(self.key, 1, 1)
		if self.unit == "quarter":
			return date(self.key // 4, self.key % 4 * 3 + 1, 1)
		if self.unit == "month":
			return date(self.key // 12, self.key % 12 + 1, 1)
		return EPOCH + timedelta(days=self.key * 7 if self.unit == "week" else self.key)

	@property
	def to_date(self):
		start = self.from_date
		if self.unit == "day":
			return start
		if self.unit == "week":
			return start + timedelta(days=6)
		last_month = {"month": start.month, "quarter": start.month + 2, "year": 12}[self.unit]
		return date(start.year, last_month, calendar.monthrange(start.year, last_month)[1])

	@property
	def label(self):
		start = self.from_date
		if self.unit == "year":
			return str(start.year)
		if self.unit == "quarter":
			return _("Q{0} {1}").format(self.key % 4 + 1, start.year)
		if self.unit == "month":
			return f"{_(calendar.month_abbr[start.month])} {start.year}"
		if self.unit == "week":
			return _("Week of {0}").format(formatdate(start))
		return formatdate(start)

	@property
	def filter(self):
		"""The list filter value that matches the bucket's records."""
		return ["between", [self.from_date.isoformat(), self.to_date.isoformat()]]
