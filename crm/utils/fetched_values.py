import frappe
from frappe.model.rename_doc import get_link_fields


def update_fetched_copies(doc, fieldnames: list[str]):
	"""Copy each changed field of `doc` onto the records that fetched it through a Link to `doc`.

	Clearing the field clears a `fetch_if_empty` copy only where it held the old value,
	so a value the record found on its own (such as an enriched logo) stays as its fallback.
	"""
	before = doc.get_doc_before_save()
	changed = [fieldname for fieldname in fieldnames if before and doc.has_value_changed(fieldname)]
	if not changed:
		return

	for link in get_link_fields(doc.doctype):
		if link.issingle:
			continue
		for df in frappe.get_meta(link.parent).get_fields_to_fetch(link.fieldname):
			source_fieldname = df.fetch_from.split(".", 1)[1]
			if source_fieldname in changed:
				update_copies(
					link.parent,
					link.fieldname,
					df,
					doc.name,
					before.get(source_fieldname),
					doc.get(source_fieldname),
				)


def update_copies(doctype: str, link_fieldname: str, df, name: str, old_value, new_value):
	"""Set `new_value` on the `df` copies of every `doctype` row that links to `name`, in one UPDATE."""
	table = frappe.qb.DocType(doctype)
	query = frappe.qb.update(table).set(table[df.fieldname], new_value).where(table[link_fieldname] == name)
	if df.fetch_if_empty and not new_value:
		query = query.where(table[df.fieldname] == old_value)
	query.run()
