import frappe
from frappe import _

LINK_COLUMN_LIMIT = 50


def validate_column_field(doctype, column_field):
	field = frappe.get_meta(doctype).get_field(column_field)
	if not field or field.fieldtype not in ("Link", "Select"):
		frappe.throw(_("Kanban columns need a Select or Link field, not {0}").format(column_field))


def keep_readable_columns(doctype, column_field, kanban_columns):
	"""A saved view's Link columns, less the linked records the user cannot see.

	A record is seen when the user can read it, or when a record the user can read links to it.
	A User field keeps only names of users.
	"""
	field = frappe.get_meta(doctype).get_field(column_field)
	names = [column.get("name") for column in kanban_columns if column.get("name")]
	if field.fieldtype != "Link" or not names:
		return kanban_columns
	if field.options == "User":
		seen = set(frappe.get_all("User", filters={"name": ["in", names]}, pluck="name"))
	else:
		seen = set(get_held_values(doctype, column_field, names))
		if frappe.has_permission(field.options, "select"):
			seen.update(
				frappe.get_list(
					field.options, filters={"name": ["in", names]}, pluck="name", limit_page_length=0
				)
			)
	return [column for column in kanban_columns if not column.get("name") or column.get("name") in seen]


def get_link_column_names(doctype, linked_doctype, fieldname):
	"""At most LINK_COLUMN_LIMIT kanban columns, one per record of `linked_doctype`.

	First the values the user's readable records hold, so their cards have a column; then, when
	the user can read `linked_doctype`, its other records, oldest first.
	"""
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


def get_held_values(doctype, fieldname, among=None):
	"""The values of `fieldname` that the user's readable records hold, at most LINK_COLUMN_LIMIT.

	With `among`, only those values, and as many as there are.
	"""
	values = frappe.get_list(
		doctype,
		fields=[fieldname],
		filters={fieldname: ["in", among] if among else ["is", "set"]},
		group_by=fieldname,
		order_by=f"{fieldname} asc",
		limit_page_length=len(among) if among else LINK_COLUMN_LIMIT,
	)
	return [value[fieldname] for value in values]
