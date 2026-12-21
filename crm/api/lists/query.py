import frappe
from frappe import _
from frappe.model.document import get_controller
from frappe.utils import make_filter_tuple

from crm.api.lists import hooks as list_hooks
from crm.api.lists.defaults import MODIFIED_COLUMN, NAME_COLUMN, ListDefaults, MetaListDefaults
from crm.utils import is_frappe_version

LINK_COLUMN_LIMIT = 50
# a cell that reads a second field of its row: the field it needs beside it
CELL_FIELDS = {
	"CRM Task": {"due_date": "all_day"},
	"Data Import": {"import_file": "google_sheets_url"},
}

COUNT_NAME = (
	{"COUNT": "name", "as": "total_count"}
	if is_frappe_version("16", above=True)
	else "count(name) as total_count"
)


class ListQuery:
	"""One page of a doctype's list, group by or cards view, with the columns and fields it shows.

	Columns come from the client, then the user's standard CRM View Settings row, then
	ListDefaults: the site-default row, then meta. A cards view has no columns: its rows
	are the name and the extra fields.
	"""

	def __init__(
		self, doctype, filters, order_by, page_length=20, view_type="list", group_by_field=None, start=0
	):
		self.doctype = doctype
		self.filters = filters
		self.order_by = order_by
		self.page_length = page_length
		self.start = start
		self.view_type = view_type or "list"
		self.group_by_field = group_by_field
		self.meta = frappe.get_meta(doctype)
		self.defaults = ListDefaults(doctype, self.view_type)
		self.is_default = True

	def run(self, columns=None, rows=None, extra_fields=None):
		"""Fetch the records; sets columns, rows, records and is_default."""
		columns, rows = self.get_columns_and_rows(columns, rows)
		self.columns = self.get_visible_columns(columns, rows)
		self.rows = rows
		self.add_extra_rows(extra_fields or [])
		records = list_hooks.get_list(
			self.doctype,
			fields=self.rows,
			filters=self.filters,
			order_by=self.order_by,
			limit_start=self.start,
			limit=self.page_length,
			# get_list leaves `_comments` out; this gives `_comment_count` instead
			with_comment_count="_comments" in self.rows,
		)
		records = parse_list_data(records or [], self.doctype)
		self.records = list_hooks.add_additional_list_data(self.doctype, records)
		return self

	@property
	def total(self):
		return get_count(self.doctype, self.filters)

	def get_total(self, count_limit=0):
		"""The record count and whether it stopped at count_limit; 0 counts every record."""
		if count_limit < 1:
			return self.total, False
		count = get_capped_count(self.doctype, self.filters, count_limit)
		return min(count, count_limit), count > count_limit

	@property
	def link_values(self):
		"""The records whose Link values get titles."""
		return self.records

	def get_columns_and_rows(self, columns, rows):
		# a card shows the fields it names, which come as extra fields
		if self.view_type == "cards":
			return [], ["name"]
		if columns or rows:
			self.is_default = False
			return columns or [dict(NAME_COLUMN), dict(MODIFIED_COLUMN)], rows or ["name"]

		if settings := self.standard_view_settings:
			self.is_default = False
			return frappe.parse_json(settings.columns), frappe.parse_json(settings.rows)

		return self.defaults.get_columns_and_rows()

	@property
	def standard_view_settings(self):
		filters = {"dt": self.doctype, "type": self.view_type, "is_standard": 1, "user": frappe.session.user}
		if frappe.db.exists("CRM View Settings", filters):
			return frappe.get_doc("CRM View Settings", filters)

	def get_visible_columns(self, columns, rows):
		"""Drop hidden fields the site-default row does not show, and fetch every column's field."""
		default_keys = self.defaults.site_default_keys
		visible = []
		for column in columns:
			key = column.get("key")
			field = self.meta.get_field(key)
			if field and field.get("hidden") and key not in default_keys:
				continue

			if key not in rows:
				rows.append(key)
			column["label"] = _(column.get("label"))
			if key == "_liked_by" and column.get("width") == "10rem":
				column["width"] = "50px"
			visible.append(column)
		return visible

	def add_extra_rows(self, extra_fields):
		# the image field draws the title's avatar, in a linked list too
		for field in [*extra_fields, self.group_by_field, self.meta.image_field]:
			if field and field not in self.rows:
				self.rows.append(field)
		if self.meta.track_seen and "_seen" not in self.rows:
			self.rows.append("_seen")
		add_cell_fields(self.meta, self.rows)
		list_hooks.add_name_field(self.doctype, self.rows)


class KanbanQuery:
	"""The columns of a doctype's kanban view, each with a page of records.

	The title and card fields come from the client, then the controller's
	default_kanban_settings, then meta. The rows come from the client, then ListDefaults.
	"""

	def __init__(self, doctype, filters, order_by, column_field=None):
		self.doctype = doctype
		self.filters = filters
		self.order_by = order_by
		self.column_field = column_field
		self.controller = get_controller(doctype)
		self.defaults = MetaListDefaults(frappe.get_meta(doctype))

	def run(self, kanban_columns=None, title_field=None, kanban_fields=None, rows=None, extra_fields=None):
		"""Fetch each column's records; sets kanban_columns, title_field, kanban_fields, rows and columns.

		Every card gets its email, comment, task and note counts.
		"""
		# get_list adds name only when no fields are given
		self.rows = list(rows or self.default_rows or ["name"])
		self.validate_column_field()
		self.kanban_columns = cap_columns(
			[
				column
				for column in self.keep_readable_columns(kanban_columns) or self.get_column_names()
				if not self.is_guest_column(column)
			]
		)
		self.title_field = title_field or self.kanban_settings.get("title_field") or self.defaults.title_field
		self.kanban_fields = kanban_fields or self.default_kanban_fields
		for field in [self.title_field, *self.kanban_fields, *(extra_fields or [])]:
			if field not in self.rows:
				self.rows.append(field)
		add_cell_fields(frappe.get_meta(self.doctype), self.rows)
		list_hooks.add_name_field(self.doctype, self.rows)
		self.columns = [self.get_column(kanban_column) for kanban_column in self.kanban_columns]
		set_activity_counts(self.records, self.doctype)
		list_hooks.add_additional_list_data(self.doctype, self.records)
		return self

	@property
	def total(self):
		return get_count(self.doctype, self.filters)

	@property
	def records(self):
		"""The records of every column, in one list."""
		return [record for column in self.columns for record in column["data"]]

	@property
	def link_values(self):
		"""The records plus each column's own value, so a Link column has a title with no cards."""
		columns = [{self.column_field: column["column"].get("name")} for column in self.columns]
		return [*self.records, *columns]

	@property
	def kanban_settings(self):
		if hasattr(self.controller, "default_kanban_settings"):
			return self.controller.default_kanban_settings()
		return {}

	@property
	def default_column_field(self):
		return self.kanban_settings.get("column_field") or self.defaults.select_field

	@property
	def default_rows(self):
		return ListDefaults(self.doctype, "kanban").get_columns_and_rows()[1]

	@property
	def default_kanban_fields(self):
		if fields := self.kanban_settings.get("kanban_fields"):
			return frappe.parse_json(fields)
		if self.kanban_settings:
			return ["name"]
		return self.defaults.get_card_fields(self.column_field) or ["name"]

	def validate_column_field(self):
		if not self.column_field:
			return
		field = self.defaults.meta.get_field(self.column_field)
		if not field or field.fieldtype not in ("Link", "Select"):
			frappe.throw(_("Kanban columns need a Select or Link field, not {0}").format(self.column_field))

	def get_column_names(self):
		"""One column per Link record or Select option of the column field."""
		if not self.column_field:
			return []
		field = self.defaults.meta.get_field(self.column_field)
		if field.fieldtype == "Link":
			return get_link_column_names(self.doctype, field.options, field.fieldname)
		return [{"name": option} for option in (field.options or "").split("\n") if option]

	def keep_readable_columns(self, kanban_columns):
		"""A saved view's Link columns, less the linked records the user cannot see.

		A record is seen when the user can read it, or when a record the user can read links to it.
		A User field keeps only names of users.
		"""
		field = self.defaults.meta.get_field(self.column_field) if self.column_field else None
		if not kanban_columns or not field or field.fieldtype != "Link":
			return kanban_columns
		names = [column.get("name") for column in kanban_columns if column.get("name")]
		if not names:
			return kanban_columns
		if field.options == "User":
			seen = set(frappe.get_all("User", filters={"name": ["in", names]}, pluck="name"))
			return [
				column for column in kanban_columns if not column.get("name") or column.get("name") in seen
			]
		seen = set(get_held_values(self.doctype, field.fieldname, names))
		if frappe.has_permission(field.options, "select"):
			seen.update(
				frappe.get_list(
					field.options, filters={"name": ["in", names]}, pluck="name", limit_page_length=0
				)
			)
		return [column for column in kanban_columns if not column.get("name") or column.get("name") in seen]

	def is_guest_column(self, kanban_column):
		"""Whether the column is Guest on a User field; a saved view made on the old board can hold one."""
		field = self.defaults.meta.get_field(self.column_field) if self.column_field else None
		return bool(field and field.options == "User" and kanban_column.get("name") == "Guest")

	def get_column(self, kanban_column):
		"""Fetch one column's records; adds count and all_count to the column."""
		filters = convert_filter_to_tuple(self.doctype, self.filters) if self.filters else []
		if self.column_field and kanban_column.get("name"):
			filters.append([self.doctype, self.column_field, "=", kanban_column.get("name")])

		order = kanban_column.get("order")
		records = [] if kanban_column.get("delete") else self.get_column_records(kanban_column, filters)
		if not kanban_column.get("delete"):
			kanban_column["all_count"] = get_count(self.doctype, filters)
			kanban_column["count"] = len(records)

		if order:
			records = sorted(
				records,
				key=lambda x: order.index(x.get("name")) if x.get("name") in order else len(order),
			)
		return {"column": kanban_column, "fields": self.kanban_fields, "data": records}

	def get_column_records(self, kanban_column, filters):
		page_length = kanban_column.get("page_length", 20)
		if order := kanban_column.get("order"):
			return get_records_based_on_order(self.doctype, self.rows, filters, page_length, order)
		return list_hooks.get_list(
			self.doctype,
			fields=self.rows,
			filters=filters,
			order_by=self.order_by,
			limit=page_length,
		)


def get_link_column_names(doctype, linked_doctype, fieldname):
	"""At most LINK_COLUMN_LIMIT kanban columns, one per record of `linked_doctype`.

	First the values the user's readable records hold, so their cards have a column; then, when
	the user can read `linked_doctype`, its other records, oldest first. A User field gets
	get_user_column_names.
	"""
	if linked_doctype == "User":
		return get_user_column_names(doctype, fieldname)
	names = get_held_values(doctype, fieldname)
	room = LINK_COLUMN_LIMIT - len(names)
	if room > 0 and frappe.has_permission(linked_doctype, "select"):
		names += frappe.get_list(
			linked_doctype,
			filters={"name": ["not in", names]} if names else None,
			order_by="modified asc",
			pluck="name",
			limit_page_length=room,
		)
	return [{"name": name} for name in names]


def cap_columns(kanban_columns):
	"""At most LINK_COLUMN_LIMIT shown and as many hidden columns; each shown one costs two queries."""
	shown = [column for column in kanban_columns if not column.get("delete")][:LINK_COLUMN_LIMIT]
	hidden = [column for column in kanban_columns if column.get("delete")][:LINK_COLUMN_LIMIT]
	kept = {id(column) for column in shown + hidden}
	return [column for column in kanban_columns if id(column) in kept]


def get_user_column_names(doctype, fieldname):
	"""One column per user who holds a record the user can read, by full name; never Guest.

	Up to LINK_COLUMN_LIMIT other enabled system users come as hidden columns, so Add Column
	can bring back an owner with no records to drop a card on. Filters do not change the columns.
	"""
	held = frappe.get_all(
		"User",
		filters=[["name", "in", get_held_values(doctype, fieldname) or [""]], ["name", "!=", "Guest"]],
		order_by="full_name asc",
		pluck="name",
	)
	others = []
	if frappe.has_permission("User", "select"):
		others = frappe.get_list(
			"User",
			filters={
				"enabled": 1,
				"user_type": "System User",
				"name": ["not in", [*held, "Guest", "Administrator"]],
			},
			order_by="full_name asc",
			limit_page_length=LINK_COLUMN_LIMIT,
			pluck="name",
		)
	return [{"name": name} for name in held] + [{"name": name, "delete": True} for name in others]


def get_held_values(doctype, fieldname, among=None):
	"""The values of `fieldname` that the user's readable records hold, at most LINK_COLUMN_LIMIT.

	With `among`, only those values, and as many as there are.
	"""
	values = list_hooks.get_list(
		doctype,
		fields=[fieldname],
		filters={fieldname: ["in", among] if among else ["is", "set"]},
		group_by=fieldname,
		order_by=f"{fieldname} asc",
		limit=len(among) if among else LINK_COLUMN_LIMIT,
	)
	return [value[fieldname] for value in values]


def prepare_filters(doctype, filters, default_filters=None):
	"""Copy the filters with @me set to the session user, page filters added, and Comments matched."""
	filters = frappe._dict(filters or {})
	for key in filters:
		value = filters[key]
		if isinstance(value, list):
			if "@me" in value:
				value[value.index("@me")] = frappe.session.user
			elif "%@me%" in value:
				for i in [i for i, v in enumerate(value) if v == "%@me%"]:
					value[i] = "%" + frappe.session.user + "%"
		elif value == "@me":
			filters[key] = frappe.session.user

	if default_filters:
		filters.update(frappe.parse_json(default_filters))

	apply_comments_filter(doctype, filters)
	return filters


def add_child_filter(doctype, filters, child_filter):
	"""Narrow `filters` to the records of `doctype` with a row of a child table whose field holds a value.

	child_filter: {"doctype": the child table, "fieldname": its field, "value": the value}. The rows
	are read with the user's permission on `doctype`, and a record with two such rows counts once.
	"""
	child_doctype, fieldname = child_filter.get("doctype"), child_filter.get("fieldname")
	if child_doctype not in {field.options for field in frappe.get_meta(doctype).get_table_fields()}:
		frappe.throw(_("{0} is not a child table of {1}").format(child_doctype, doctype))
	if not frappe.get_meta(child_doctype).has_field(fieldname):
		frappe.throw(_("{0} has no field {1}").format(child_doctype, fieldname))
	if "name" in filters:
		frappe.throw(_("A child table filter cannot be combined with a name filter"))

	filters["name"] = [
		"in",
		frappe.get_list(
			child_doctype,
			filters={fieldname: child_filter.get("value"), "parenttype": doctype},
			fields=["parent"],
			parent_doctype=doctype,
			distinct=True,
			pluck="parent",
			limit_page_length=0,
		),
	]


def apply_comments_filter(doctype, filters):
	"""Match the Comments filter against the Comment doctype instead of `_comments`.

	`_comments` is a cache Frappe keeps on the parent doc and it only stores the
	first ~100 characters of each comment, so `like` on it misses later text.
	"""
	value = filters.get("_comments")
	if not isinstance(value, list | tuple) or len(value) != 2:
		return

	operator, text = str(value[0]).lower(), value[1]
	if operator not in ("like", "not like"):
		return

	commented = frappe.get_all(
		"Comment",
		filters={"reference_doctype": doctype, "comment_type": "Comment", "content": ["like", text]},
		pluck="reference_name",
		distinct=True,
		limit_page_length=0,
	)
	filters.pop("_comments")

	if "name" not in filters:
		filters["name"] = ["in" if operator == "like" else "not in", commented]
		return

	# a "name" filter is already set, keep it and combine both
	scoped = set(
		frappe.get_all(doctype, filters={"name": filters["name"]}, pluck="name", limit_page_length=0)
	)
	names = scoped & set(commented) if operator == "like" else scoped - set(commented)
	filters["name"] = ["in", list(names)]


def get_count(doctype, filters):
	return list_hooks.get_list(doctype, filters=filters, fields=[COUNT_NAME])[0].total_count


def get_capped_count(doctype, filters, limit):
	"""Count the records the user can read, up to limit + 1, so a count over limit means more match.

	Reads at most limit + 1 names; a COUNT over a get_list(run=False) subquery fails on Frappe 15,
	where run=False gives SQL text.
	"""
	return len(list_hooks.get_list(doctype, filters=filters, fields=["name"], order_by=None, limit=limit + 1))


def add_cell_fields(meta, rows):
	"""Add the other fields a row's cells read, whatever the columns: a Dynamic Link's doctype
	field, a Currency field's currency field, and CELL_FIELDS."""
	for key in list(rows):
		for fieldname in get_cell_fields(meta, key):
			if fieldname not in rows:
				rows.append(fieldname)


def get_cell_fields(meta, key):
	field = meta.get_field(key)
	fields = [CELL_FIELDS.get(meta.name, {}).get(key)]
	if field and field.fieldtype == "Dynamic Link":
		fields.append(field.options)
	if field and field.fieldtype == "Currency" and field.options and meta.has_field(field.options):
		fields.append(field.options)
	return [fieldname for fieldname in fields if fieldname]


def parse_list_data(data, doctype):
	controller = get_controller(doctype)
	if hasattr(controller, "parse_list_data"):
		data = controller.parse_list_data(data)
	return data


def convert_filter_to_tuple(doctype, filters):
	if isinstance(filters, dict):
		return [make_filter_tuple(doctype, key, value) for key, value in filters.items()]
	return filters


def get_records_based_on_order(doctype, rows, filters, page_length, order):
	filters = convert_filter_to_tuple(doctype, filters)
	in_filters = [*filters, [doctype, "name", "in", order[:page_length]]]
	records = list_hooks.get_list(
		doctype,
		fields=rows,
		filters=in_filters,
		order_by="creation desc",
		limit=page_length,
	)

	if len(records) < page_length:
		not_in_filters = [*filters, [doctype, "name", "not in", order]]
		records.extend(
			list_hooks.get_list(
				doctype,
				fields=rows,
				filters=not_in_filters,
				order_by="creation desc",
				limit=page_length - len(records),
			)
		)
	return records


def set_activity_counts(rows, doctype):
	# one grouped query per activity type instead of one query per card
	names = [d.get("name") for d in rows]
	if not names:
		return rows

	def count_by(activity_doctype, link_field, filters=None):
		result = frappe.get_all(
			activity_doctype,
			filters={"reference_doctype": doctype, link_field: ["in", names], **(filters or {})},
			fields=[link_field, COUNT_NAME],
			group_by=link_field,
		)
		return {r.get(link_field): r.total_count for r in result}

	email_counts = count_by(
		"Communication",
		"reference_name",
		{"communication_type": ["in", ["Communication", "Automated Message"]]},
	)
	comment_counts = count_by("Comment", "reference_name", {"comment_type": "Comment"})
	task_counts = count_by("CRM Task", "reference_docname")
	note_counts = count_by("FCRM Note", "reference_docname")

	for d in rows:
		name = d.get("name")
		d["_email_count"] = email_counts.get(name, 0)
		d["_comment_count"] = comment_counts.get(name, 0)
		d["_task_count"] = task_counts.get(name, 0)
		d["_note_count"] = note_counts.get(name, 0)
	return rows
