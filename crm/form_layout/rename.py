"""Rename a DocType's own field in Design mode: the DocField, its values, and every CRM layout that places it."""

import frappe
from frappe import _
from frappe.model.utils.rename_field import rename_field as rename_field_values

from crm.form_layout.app_layout import STORED_TYPES, get_app_layout, write_app_layout
from crm.form_layout.design import get_doctype_file
from crm.form_layout.doctype_fields import get_row
from crm.form_layout.site_layout import get_site_layouts, set_site_layout
from crm.form_layout.store import field_name

# DocType settings that name a field; a rename moves them along
FIELD_SETTINGS = ("title_field", "image_field", "sort_field", "subject_field", "sender_field")


def rename_field(doctype: str, old: str, new: str) -> dict:
	"""Rename `old` to `new` on the DocType and copy its values, as a Frappe patch's rename_field does;
	return {layouts, written}: the layout parts that placed it and the app files written. The old column
	and its values stay, as when a field is deleted."""
	check_new_fieldname(doctype, old, new)
	doc = frappe.get_doc("DocType", doctype)
	get_row(doc, old).fieldname = new
	for key in FIELD_SETTINGS:
		if doc.get(key) == old:
			doc.set(key, new)
	if doc.search_fields:
		doc.search_fields = ",".join(
			new if each.strip() == old else each.strip() for each in doc.search_fields.split(",")
		)
	doc.save()
	rename_field_values(doctype, old, new)
	written = [get_doctype_file(doctype)]
	layouts = rename_in_layouts(doctype, old, new, doc.custom, written)
	return {"layouts": layouts, "written": [path for path in written if path]}


def check_new_fieldname(doctype: str, old: str, new: str):
	if not new or new == old:
		frappe.throw(_("Give the field a new fieldname."), frappe.ValidationError)
	meta = frappe.get_meta(doctype)
	taken = (
		meta.has_field(new)
		or frappe.db.exists("Custom Field", {"dt": doctype, "fieldname": new})
		# a deleted field keeps its column and values; a Single has no table
		or (not meta.issingle and frappe.db.has_column(doctype, new))
	)
	if taken:
		frappe.throw(
			_("{0} already has a field or a column named {1}.").format(doctype, new), frappe.ValidationError
		)


def rename_in_layouts(doctype: str, old: str, new: str, custom: bool, written: list) -> list[str]:
	"""Rename the field in this site's layouts and, for a standard doctype, in the app's layouts.json
	(each file written is added to `written`)."""
	parts = set()
	# the app's first: a site row equal to the renamed app layout is then dropped
	for part in [] if custom else STORED_TYPES:
		layout = get_app_layout(doctype, part)
		if layout and renamed(layout, old, new):
			path = write_app_layout(doctype, part, layout)
			parts.add(part)
			if path not in written:
				written.append(path)
	for _doctype, part, layout in get_site_layouts(doctype):
		if renamed(layout, old, new):
			set_site_layout(doctype, part, layout)
			parts.add(part)
	return sorted(parts)


def renamed(node, old: str, new: str) -> bool:
	"""Rename `old` in every `fields` list of a stored layout, in place, whatever its shape; True when it was there."""
	if isinstance(node, list):
		return any([renamed(item, old, new) for item in node])
	if not isinstance(node, dict):
		return False
	found = False
	fields = node.get("fields") if isinstance(node.get("fields"), list) else []
	for index, field in enumerate(fields):
		if field_name(field) == old:
			fields[index] = {**field, "fieldname": new} if isinstance(field, dict) else new
			found = True
	return any([found, *(renamed(value, old, new) for key, value in node.items() if key != "fields")])
