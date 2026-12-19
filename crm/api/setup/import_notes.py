import json

import frappe
from frappe import _
from frappe.core.doctype.data_import.importer import Importer
from frappe.utils import escape_html

# more notes than this go to a background job
INLINE_NOTES = 500


def add_import_notes(data_import: str, column: str) -> dict:
	"""A note on each lead the import made, from that lead's row in `column`.

	A lead that already has a note titled `column` is skipped, so a second call adds nothing.
	"""
	doc = frappe.get_doc("Data Import", data_import)
	doc.check_permission("read")
	if doc.reference_doctype != "CRM Lead":
		frappe.throw(_("Notes can be added only for an import of leads"))
	frappe.has_permission("FCRM Note", "create", throw=True)
	notes = get_pending_notes(doc, column)
	queued = len(notes) > INLINE_NOTES
	if queued:
		frappe.enqueue(insert_notes, queue="long", notes=notes, title=column)
	else:
		insert_notes(notes, column)
	return {"notes": len(notes), "queued": queued}


def get_pending_notes(doc, column: str) -> list[tuple[str, str]]:
	"""(lead, text) for each imported lead with a value in the column and no note from it yet."""
	values = get_column_values(doc, column)
	logs = frappe.get_all(
		"Data Import Log",
		filters={"data_import": doc.name, "success": 1, "docname": ("is", "set")},
		fields=["docname", "row_indexes"],
		order_by="log_index",
	)
	noted = get_leads_with_note([log.docname for log in logs], column)
	notes = []
	for log in logs:
		text = next((values.get(row) for row in json.loads(log.row_indexes or "[]") if values.get(row)), None)
		if text and log.docname not in noted:
			notes.append((log.docname, text))
	return notes


def get_column_values(doc, column: str) -> dict[int, str]:
	"""{row number: text} of the column in the import's file, as the import log counts rows."""
	import_file = Importer(doc.reference_doctype, data_import=doc).import_file
	titles = [col.header_title for col in import_file.columns]
	if column not in titles:
		frappe.throw(_("The file has no column {0}").format(frappe.bold(column)))
	index = titles.index(column)
	return {
		row.row_number: str(row.data[index]).strip()
		for row in import_file.data
		if index < len(row.data) and row.data[index] not in (None, "")
	}


def get_leads_with_note(leads: list[str], title: str) -> set[str]:
	if not leads:
		return set()
	return set(
		frappe.get_all(
			"FCRM Note",
			filters={"reference_doctype": "CRM Lead", "reference_docname": ("in", leads), "title": title},
			pluck="reference_docname",
		)
	)


def insert_notes(notes: list[tuple[str, str]], title: str):
	for lead, text in notes:
		frappe.get_doc(
			{
				"doctype": "FCRM Note",
				"title": title,
				"content": f"<p>{escape_html(text)}</p>",
				"reference_doctype": "CRM Lead",
				"reference_docname": lead,
			}
		).insert()
