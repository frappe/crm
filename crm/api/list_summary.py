import re

import frappe
from frappe import _
from frappe.model import get_permitted_fields
from frappe.query_builder import Case, Field, Order, functions
from frappe.utils import cint, flt

from crm.api import list_hooks
from crm.api.date_buckets import DATE_UNITS, DateBucket
from crm.api.link_titles import get_link_titles
from crm.api.list_defaults import MetaListDefaults

MAX_VALUES = 4
MAX_PAGE_LENGTH = 50
# a Link field's own order reads at most this many records of the linked doctype
MAX_ORDERED_LINKS = 200
AGGREGATES = {"sum": functions.Sum, "avg": functions.Avg, "min": functions.Min, "max": functions.Max}
VALUE_FIELDTYPES = ("Int", "Float", "Currency", "Percent")
GROUP_FIELDTYPES = ("Select", "Link", "Data", "Autocomplete", "Check", "Date", "Datetime")
TEXT_FIELDTYPES = ("Select", "Link", "Data", "Autocomplete")
ORDER_PATTERN = re.compile(r"^(label|count|value_(\d)) (asc|desc)$")
STANDARD_GROUP_FIELDS = (
	{"fieldname": "owner", "label": "Created By", "fieldtype": "Link", "options": "User"},
	{"fieldname": "modified_by", "label": "Last Updated By", "fieldtype": "Link", "options": "User"},
	{"fieldname": "creation", "label": "Created On", "fieldtype": "Datetime"},
	{"fieldname": "modified", "label": "Last Updated On", "fieldtype": "Datetime"},
)


class SummarySetup:
	"""A summary view's group field, values and row order, checked against the doctype's meta.

	Saved in CRM View Settings `group_by_settings` as {"group_by": [{"fieldname", "date_unit"}],
	"values": [{"function", "fieldname"}], "order"}; group_by is a list so a second level fits later.
	"""

	def __init__(self, doctype, group_by=None, date_unit=None, values=None, order=None):
		self.doctype = doctype
		self.meta = frappe.get_meta(doctype)
		self.group_field = self.get_group_field(group_by or self.default_group_by)
		self.date_unit = self.get_date_unit(date_unit)
		self.values = self.get_values(values or [])
		self.order = self.get_order(order)

	@classmethod
	def from_settings(cls, doctype, settings=None, group_by=None, date_unit=None, values=None, order=None):
		"""The arguments given, then the saved group_by_settings, then the defaults."""
		settings = settings or {}
		if not isinstance(settings, dict) or not isinstance(settings.get("group_by") or [], list):
			frappe.throw(_("Summary settings must be a dict with a group_by list, got {0}").format(settings))
		saved_group = (settings.get("group_by") or [{}])[0]
		if not group_by or group_by == saved_group.get("fieldname"):
			group_by = saved_group.get("fieldname")
			date_unit = date_unit or saved_group.get("date_unit")
		values = values if values is not None else settings.get("values")
		order = order if order is not None else settings.get("order")
		return cls(doctype, group_by, date_unit, values, order)

	@property
	def default_group_by(self):
		"""The status field, else the list's Select field, else the first Link field, else Created By."""
		status = self.meta.get_field("status")
		if status and status.fieldtype in ("Select", "Link") and not status.hidden:
			return "status"
		defaults = MetaListDefaults(self.meta)
		link = next((field for field in defaults.value_fields if field.fieldtype == "Link"), None)
		return defaults.select_field or (link.fieldname if link else "owner")

	def get_group_field(self, fieldname):
		standard = next((field for field in STANDARD_GROUP_FIELDS if field["fieldname"] == fieldname), None)
		field = self.meta.get_field(fieldname) or (frappe._dict(standard) if standard else None)
		if not field or field.fieldtype not in GROUP_FIELDTYPES:
			frappe.throw(
				_(
					"A summary of {0} cannot group by {1}: use a Select, Link, Data, Check, Date or Datetime field"
				).format(_(self.doctype), fieldname)
			)
		return field

	def get_date_unit(self, date_unit):
		if self.group_field.fieldtype not in ("Date", "Datetime"):
			return None
		if date_unit and date_unit not in DATE_UNITS:
			frappe.throw(_("{0} is not a date unit: use {1}").format(date_unit, ", ".join(DATE_UNITS)))
		return date_unit or "month"

	def get_values(self, values):
		"""The values besides the count, which every group always has."""
		if not isinstance(values, list) or len(values) > MAX_VALUES:
			frappe.throw(_("A summary shows a list of at most {0} values").format(MAX_VALUES))
		values = [
			value for value in values if not (isinstance(value, dict) and value.get("function") == "count")
		]
		rate_field = list_hooks.get_exchange_rate_field(self.doctype) if values else None
		return [SummaryValue(self.meta, value, rate_field) for value in values]

	def get_order(self, order):
		if not order:
			return None
		match = ORDER_PATTERN.match(order)
		if not match or (match.group(2) and int(match.group(2)) >= len(self.values)):
			frappe.throw(
				_("Order {0} must be label, count or value_<n> (a value's index), then asc or desc").format(
					order
				)
			)
		return order

	@property
	def fieldnames(self):
		"""The fields the groups read from each record."""
		fieldnames = [self.group_field.fieldname]
		for value in self.values:
			fieldnames += [value.fieldname, value.rate_field]
		return list(dict.fromkeys(fieldname for fieldname in fieldnames if fieldname))

	def as_settings(self):
		return {
			"group_by": [{"fieldname": self.group_field.fieldname, "date_unit": self.date_unit}],
			"values": [value.as_setting() for value in self.values],
			"order": self.order,
		}

	def get_group_field_info(self):
		field = self.group_field
		return {
			"fieldname": field.fieldname,
			"label": _(field.label),
			"fieldtype": field.fieldtype,
			"options": field.options,
			"date_unit": self.date_unit,
		}


class SummaryValue:
	"""The sum, average, min or max of a number field; Currency in the base currency when the doctype converts it."""

	def __init__(self, meta, value, rate_field=None):
		value = value if isinstance(value, dict) else {}
		self.function = value.get("function")
		self.fieldname = value.get("fieldname")
		if self.function not in AGGREGATES:
			frappe.throw(_("{0} is not a value function: use sum, avg, min or max").format(self.function))
		self.field = meta.get_field(self.fieldname) if isinstance(self.fieldname, str) else None
		if not self.field or self.field.fieldtype not in VALUE_FIELDTYPES:
			frappe.throw(_("{0} is not a number field of {1}").format(self.fieldname, _(meta.name)))
		self.rate_field = rate_field if self.field.fieldtype == "Currency" else None

	def get_term(self, records):
		term = Field(self.fieldname, table=records)
		if self.rate_field:
			term = term * functions.Coalesce(Field(self.rate_field, table=records), 1)
		return AGGREGATES[self.function](term)

	def parse(self, value):
		"""A sum of no records is 0; an average, min or max of none is None."""
		if value is None and self.function != "sum":
			return None
		return flt(value)

	@property
	def label(self):
		labels = {
			"sum": _("Sum of {0}"),
			"avg": _("Average of {0}"),
			"min": _("Min of {0}"),
			"max": _("Max of {0}"),
		}
		return labels[self.function].format(_(self.field.label))

	def as_setting(self):
		return {"function": self.function, "fieldname": self.fieldname}

	def as_dict(self):
		"""The value's label and type; currency names the base currency only when the values are converted."""
		return {
			"function": self.function,
			"fieldname": self.fieldname,
			"label": self.label,
			"fieldtype": self.field.fieldtype,
			"currency": get_base_currency() if self.rate_field else None,
			"is_converted": bool(self.rate_field),
		}


class SummaryQuery:
	"""The groups of the records the user can read, each with its count and values, and their total."""

	def __init__(self, setup, filters):
		self.setup = setup
		self.check_field_permissions()
		query = list_hooks.get_list_query(setup.doctype, fields=setup.fieldnames, filters=filters)
		self.records = query.as_("records")
		self.key = self.get_key_term()
		self.count = functions.Count("*")
		self.value_terms = [value.get_term(self.records) for value in setup.values]

	def check_field_permissions(self):
		"""get_list drops the fields a user cannot read; a summary of one would be wrong, so it throws."""
		permitted = set(get_permitted_fields(self.setup.doctype))
		for fieldname in self.setup.fieldnames:
			if fieldname not in permitted:
				raise frappe.PermissionError(
					_("You do not have permission to read {0} of {1}").format(
						fieldname, _(self.setup.doctype)
					)
				)

	def get_key_term(self):
		term = Field(self.setup.group_field.fieldname, table=self.records)
		if self.setup.date_unit:
			return DateBucket.get_key_term(term, self.setup.date_unit)
		if self.setup.group_field.fieldtype in TEXT_FIELDTYPES:
			return functions.NullIf(term, "")
		return term

	def get_page(self, start=0, page_length=MAX_PAGE_LENGTH):
		"""One page of groups, the total over every group, and whether more groups follow."""
		start, page_length = max(cint(start), 0), min(max(cint(page_length), 1), MAX_PAGE_LENGTH)
		groups = self.get_groups(start, page_length)
		group_count = self.group_count
		return {
			"groups": groups,
			"total": self.total,
			"group_count": group_count,
			"has_more": start + len(groups) < group_count,
			"group_field": self.setup.get_group_field_info(),
			"values": [value.as_dict() for value in self.setup.values],
			"link_titles": self.get_link_titles(groups),
		}

	def get_groups(self, start=0, page_length=None):
		"""The groups in the setup's order; every group when page_length is None."""
		values = [term.as_(f"value_{index}") for index, term in enumerate(self.value_terms)]
		query = (
			frappe.qb.from_(self.records)
			.select(self.key.as_("group_key"), self.count.as_("count"), *values)
			.groupby(self.key)
		)
		for term, order in self.order_terms:
			query = query.orderby(term, order=order)
		if page_length:
			query = query.limit(page_length).offset(start)
		return [self.get_group(row) for row in query.run(as_dict=True)]

	@property
	def total(self):
		values = [term.as_(f"value_{index}") for index, term in enumerate(self.value_terms)]
		row = frappe.qb.from_(self.records).select(self.count.as_("count"), *values).run(as_dict=True)[0]
		return {"count": cint(row.count), "values": self.parse_values(row)}

	@property
	def group_count(self):
		groups = frappe.qb.from_(self.records).select(self.key.as_("group_key")).groupby(self.key)
		return cint(frappe.qb.from_(groups).select(functions.Count("*")).run()[0][0])

	@property
	def order_terms(self):
		"""Not set last, then the chosen order, then the group key so pages never overlap."""
		not_set_last = Case().when(self.key.isnull(), 1).else_(0)
		return [(not_set_last, Order.asc), *self.get_chosen_order(), (self.key, Order.asc)]

	def get_chosen_order(self):
		"""The order asked for, else the field's own: dates oldest first, Select options, Link positions."""
		if self.setup.order:
			column, direction = self.setup.order.split()
			if column in ("label", "count"):
				term = self.key if column == "label" else self.count
			else:
				term = self.value_terms[int(column.removeprefix("value_"))]
			return [(term, Order[direction])]
		if self.setup.date_unit:
			return []
		if own_order := self.get_own_order():
			return [(own_order, Order.asc)]
		return [(self.count, Order.desc)]

	def get_own_order(self):
		field = self.setup.group_field
		if field.fieldtype == "Select":
			names = [option for option in (field.options or "").split("\n") if option]
		elif field.fieldtype == "Link":
			names = get_positioned_names(field.options)
		else:
			return None
		if not names:
			return None
		case = Case()
		for index, name in enumerate(names):
			case = case.when(self.key == name, index)
		return case.else_(len(names))

	def get_group(self, row):
		group = self.get_group_value(row.group_key)
		return {**group, "count": cint(row.count), "values": self.parse_values(row)}

	def get_group_value(self, key):
		"""The group's value, label, the list filter value that opens its records, and is_not_set."""
		if key is None:
			return {"value": None, "label": _("Not set"), "filter": ["is", "not set"], "is_not_set": True}
		if self.setup.date_unit:
			bucket = DateBucket(self.setup.date_unit, key)
			value, label, list_filter = bucket.from_date.isoformat(), bucket.label, bucket.filter
		elif self.setup.group_field.fieldtype == "Check":
			value = cint(key)
			label, list_filter = _("Yes") if value else _("No"), value
		else:
			value, label, list_filter = (
				key,
				_(key) if self.setup.group_field.fieldtype == "Select" else key,
				key,
			)
		return {"value": value, "label": label, "filter": list_filter, "is_not_set": False}

	def parse_values(self, row):
		return [value.parse(row[f"value_{index}"]) for index, value in enumerate(self.setup.values)]

	def get_link_titles(self, groups):
		field = self.setup.group_field
		if field.fieldtype != "Link" or not self.setup.meta.get_field(field.fieldname):
			return {}
		records = [{field.fieldname: group["value"]} for group in groups if not group["is_not_set"]]
		return get_link_titles(self.setup.doctype, records)


def get_column_totals(doctype, filters, column_field, column_total):
	"""Each kanban column's total of one value over all its records, by column name, and the value's info."""
	if not isinstance(column_total, dict) or column_total.get("function") not in AGGREGATES:
		frappe.throw(
			_("A column total is a dict with function sum, avg, min or max, got {0}").format(column_total)
		)
	setup = SummarySetup(doctype, column_field, values=[column_total])
	groups = SummaryQuery(setup, filters).get_groups()
	totals = {group["value"]: group["values"][0] for group in groups if not group["is_not_set"]}
	return setup.values[0], totals


def get_positioned_names(linked_doctype):
	"""The records of a linked doctype in the order of its `position` field, when it has one the user can read."""
	field = frappe.get_meta(linked_doctype).get_field("position")
	if not field or field.fieldtype != "Int":
		return []
	if not (frappe.has_permission(linked_doctype, "select") or frappe.has_permission(linked_doctype, "read")):
		return []
	return frappe.get_list(
		linked_doctype, fields=["name"], order_by="position asc", limit=MAX_ORDERED_LINKS, pluck="name"
	)


def get_base_currency():
	return frappe.db.get_single_value("FCRM Settings", "currency") or "USD"
