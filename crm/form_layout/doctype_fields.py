"""A custom doctype's own fields: the dialog changes them on the DocType itself, never through Custom
Fields or Property Setters. A custom doctype needs no developer mode for that."""

import frappe


def add_field(doctype: str, values: dict) -> str:
	"""Append a DocField row; the DocType's save makes its fieldname from the label and adds the column."""
	doc = frappe.get_doc("DocType", doctype)
	row = doc.append("fields", values)
	doc.save()
	return row.fieldname


def set_field_properties(doctype: str, fieldname: str, properties: dict):
	doc = frappe.get_doc("DocType", doctype)
	get_row(doc, fieldname).update(properties)
	doc.save()


def delete_field(doctype: str, fieldname: str):
	"""Remove the DocField row; as with a Custom Field, the column and its values stay in the table."""
	doc = frappe.get_doc("DocType", doctype)
	doc.remove(get_row(doc, fieldname))
	doc.save()


def get_row(doc, fieldname: str):
	for row in doc.fields:
		if row.fieldname == fieldname:
			return row
	frappe.throw(frappe._("{0} has no field {1}").format(doc.name, fieldname), frappe.DoesNotExistError)
