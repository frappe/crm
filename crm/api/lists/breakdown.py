import frappe
from frappe import _
from frappe.model import get_permitted_fields
from frappe.query_builder import DocType, Field, Order, functions
from frappe.utils import cint

from crm.api.lists import hooks as list_hooks

MAX_GROUP_FIELDS = 5
MAX_AGGREGATES = 10
MAX_PAGE_LENGTH = 500
# groups counted for total_count; past it the count stops and total_capped is True
MAX_GROUP_COUNT = 1000
ASSIGNED_TO = "_assign"
# as frappe's GroupBy offers them: free and long text make poor groups
GROUP_FIELDTYPES = (
	"Select",
	"Link",
	"Dynamic Link",
	"Data",
	"Autocomplete",
	"Check",
	"Int",
	"Date",
	"Rating",
)
STANDARD_GROUP_FIELDS = (ASSIGNED_TO, "owner", "modified_by", "_user_tags", "docstatus")
NUMBER_FIELDTYPES = ("Int", "Float", "Currency", "Percent", "Duration")
TIME_FIELDTYPES = ("Date", "Datetime", "Time")
STANDARD_TIME_FIELDS = ("creation", "modified")
FUNCTIONS = {
	"count": functions.Count,
	"sum": functions.Sum,
	"avg": functions.Avg,
	"min": functions.Min,
	"max": functions.Max,
}


class Breakdown:
	"""The groups of a doctype's records the user can read, each with its aggregates."""

	def __init__(self, doctype, group_by, aggregates=None, filters=None, order_by=None):
		self.doctype = doctype
		self.meta = frappe.get_meta(doctype)
		self.group_fields = self.get_group_fields(group_by)
		self.aggregates = self.get_aggregates(aggregates or [])
		self.check_field_permissions()
		self.records = self.get_records_query(filters).as_("records")
		self.assignments = self.get_assignments_query() if ASSIGNED_TO in self.group_fields else None
		self.group_terms = {fieldname: self.get_group_term(fieldname) for fieldname in self.group_fields}
		self.order_terms = self.get_order_terms(order_by)

	def get_page(self, start=0, page_length=50, with_totals=False):
		"""One page of groups, whether more follow, the capped group count and the totals row."""
		start, page_length = max(cint(start), 0), min(max(cint(page_length), 1), MAX_PAGE_LENGTH)
		rows = self.get_rows(start, page_length + 1)
		total_count = self.group_count
		return {
			"rows": rows[:page_length],
			"has_more": len(rows) > page_length,
			"total_count": min(total_count, MAX_GROUP_COUNT),
			"total_capped": total_count > MAX_GROUP_COUNT,
			"totals": self.totals if with_totals else None,
		}

	def get_rows(self, start, limit):
		query = self.from_records().select(
			*(term.as_(fieldname) for fieldname, term in self.group_terms.items()),
			*self.get_aggregate_terms(),
		)
		query = query.groupby(*self.group_terms.values())
		for term, order in self.order_terms:
			query = query.orderby(term, order=order)
		return query.limit(limit).offset(start).run(as_dict=True)

	@property
	def group_count(self):
		"""The number of groups, counted up to one past MAX_GROUP_COUNT."""
		groups = (
			self.from_records()
			.select(*(term.as_(fieldname) for fieldname, term in self.group_terms.items()))
			.groupby(*self.group_terms.values())
			.limit(MAX_GROUP_COUNT + 1)
		)
		return cint(frappe.qb.from_(groups).select(functions.Count("*")).run()[0][0])

	@property
	def totals(self):
		"""The aggregates over every record, ungrouped, so an average or a max is the true one."""
		if not self.aggregates:
			return {}
		return frappe.qb.from_(self.records).select(*self.get_aggregate_terms()).run(as_dict=True)[0]

	def from_records(self):
		"""The records, joined to their assignees when grouped by them: a record counts under each."""
		query = frappe.qb.from_(self.records)
		if self.assignments:
			name = Field("name", table=self.records)
			if frappe.db.db_type == "postgres" and self.meta.autoname == "autoincrement":
				name = functions.Cast(name, "varchar")
			query = query.left_join(self.assignments).on(
				Field("reference_name", table=self.assignments) == name
			)
		return query

	def get_aggregate_terms(self):
		return [aggregate.get_term(self.records).as_(aggregate.key) for aggregate in self.aggregates]

	def get_group_fields(self, group_by):
		if not group_by or len(group_by) > MAX_GROUP_FIELDS or len(set(group_by)) != len(group_by):
			frappe.throw(_("Group by 1 to {0} different fields").format(MAX_GROUP_FIELDS))
		for fieldname in group_by:
			if fieldname in STANDARD_GROUP_FIELDS:
				continue
			field = self.meta.get_field(fieldname)
			if not field or field.is_virtual or field.fieldtype not in GROUP_FIELDTYPES:
				frappe.throw(
					_("{0} cannot be grouped by {1}: use a {2} field").format(
						_(self.doctype), fieldname, ", ".join(GROUP_FIELDTYPES)
					)
				)
		return list(group_by)

	def get_aggregates(self, aggregates):
		if len(aggregates) > MAX_AGGREGATES:
			frappe.throw(_("A breakdown shows at most {0} aggregates").format(MAX_AGGREGATES))
		parsed = [BreakdownAggregate(self.meta, aggregate) for aggregate in aggregates]
		keys = [aggregate.key for aggregate in parsed]
		if len(set(keys)) != len(keys) or set(keys) & set(self.group_fields):
			frappe.throw(_("Each aggregate must be different from the others and from the group fields"))
		return parsed

	def check_field_permissions(self):
		"""get_list drops a field the user cannot read; a group or a sum of one would be wrong, so throw."""
		permitted = set(get_permitted_fields(self.doctype)) | set(STANDARD_GROUP_FIELDS)
		masked = {field.fieldname for field in self.meta.get_masked_fields()}
		for fieldname in self.fieldnames:
			if fieldname not in permitted or fieldname in masked:
				raise frappe.PermissionError(
					_("You do not have permission to read {0} of {1}").format(fieldname, _(self.doctype))
				)

	@property
	def fieldnames(self):
		"""The columns the groups read from each record."""
		fieldnames = [fieldname for fieldname in self.group_fields if fieldname != ASSIGNED_TO]
		fieldnames += [aggregate.fieldname for aggregate in self.aggregates if aggregate.fieldname]
		return list(dict.fromkeys(fieldnames))

	def get_records_query(self, filters):
		"""The records the user can read, as the list reads them, with the columns the groups need."""
		return list_hooks.get_list_query(
			self.doctype, fields=["name", *self.fieldnames], filters=filters, order_by=""
		)

	def get_assignments_query(self):
		"""Each record's users, from its open assignments, as frappe keeps `_assign`."""
		todo = DocType("ToDo")
		return (
			frappe.qb.from_(todo)
			.select(todo.reference_name, todo.allocated_to)
			.distinct()
			.where(
				(todo.reference_type == self.doctype)
				& todo.status.notin(("Cancelled", "Closed"))
				& todo.allocated_to.isnotnull()
				& (todo.allocated_to != "")
			)
		).as_("assignments")

	def get_group_term(self, fieldname):
		if fieldname == ASSIGNED_TO:
			return Field("allocated_to", table=self.assignments)
		return Field(fieldname, table=self.records)

	def get_order_terms(self, order_by):
		"""The sort asked for, else the first aggregate largest first; then the group fields so pages never overlap."""
		terms = {**self.group_terms}
		for aggregate in self.aggregates:
			terms[aggregate.key] = aggregate.get_term(self.records)
		key, direction = self.parse_order_by(order_by, terms)
		order = [(terms[key], Order[direction])] if key else []
		return order + [(term, Order.asc) for fieldname, term in self.group_terms.items() if fieldname != key]

	def parse_order_by(self, order_by, terms):
		if not order_by:
			return (self.aggregates[0].key, "desc") if self.aggregates else (None, None)
		key, _sep, direction = order_by.strip().partition(" ")
		direction = direction.strip().lower() or "asc"
		if key not in terms or direction not in ("asc", "desc"):
			frappe.throw(
				_("Sort by a group field or an aggregate key, then asc or desc: {0}").format(", ".join(terms))
			)
		return key, direction


class BreakdownAggregate:
	"""A count of each group's records, or the sum, average, min or max of one field.

	Its key in a row is "count", or the function and the field, such as "sum_deal_value".
	"""

	def __init__(self, meta, aggregate):
		aggregate = aggregate if isinstance(aggregate, dict) else {}
		self.function = aggregate.get("function")
		self.fieldname = aggregate.get("fieldname") or None
		if self.function not in FUNCTIONS:
			frappe.throw(_("{0} is not an aggregate: use {1}").format(self.function, ", ".join(FUNCTIONS)))
		if self.function == "count":
			self.fieldname = None
		elif self.fieldname not in self.get_field_names(meta):
			frappe.throw(
				_("{0} of {1} cannot be taken from {2}").format(self.function, _(meta.name), self.fieldname)
			)

	@property
	def key(self):
		return "count" if self.function == "count" else f"{self.function}_{self.fieldname}"

	def get_term(self, records):
		if self.function == "count":
			return functions.Count("*")
		return FUNCTIONS[self.function](Field(self.fieldname, table=records))

	def get_field_names(self, meta):
		"""As frappe's GroupBy offers them: numbers; a rating unless summed; dates and times for min and max."""
		fieldtypes = NUMBER_FIELDTYPES + (() if self.function == "sum" else ("Rating",))
		if self.function in ("min", "max"):
			fieldtypes += TIME_FIELDTYPES
		names = [
			field.fieldname for field in meta.fields if field.fieldtype in fieldtypes and not field.is_virtual
		]
		return names + list(STANDARD_TIME_FIELDS if self.function in ("min", "max") else ())
