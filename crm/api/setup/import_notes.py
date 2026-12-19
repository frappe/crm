import datetime
import json

import frappe
from frappe import _
from frappe.core.doctype.data_import.importer import Importer
from frappe.utils import escape_html

# imports with more leads than this add their notes in a background job
INLINE_LEADS = 500
TITLE_LENGTH = 140


def add_import_notes(data_import: str, column: str) -> dict:
	"""A note on each lead the import made, from that lead's row in `column`.

	A lead that already has a note titled `column` is skipped, so a second call adds nothing.
	"""
	doc = frappe.get_doc("Data Import", data_import)
	doc.check_permission("read")
	if doc.reference_doctype != "CRM Lead":
		frappe.throw(_("Notes can be added only for an import of leads"))
	frappe.has_permission("FCRM Note", "create", throw=True)
	leads = frappe.db.count("Data Import Log", {"data_import": doc.name, "success": 1})
	if leads <= INLINE_LEADS:
		return {"notes": add_notes(doc.name, column), "queued": False}
	frappe.enqueue(
		add_notes,
		queue="long",
		job_id=f"crm-import-notes:{doc.name}:{column}",
		deduplicate=True,
		data_import=doc.name,
		column=column,
	)
	return {"notes": leads, "queued": True}


def add_notes(data_import: str, column: str) -> int:
	notes = get_pending_notes(frappe.get_doc("Data Import", data_import), column)
	for lead, text in notes:
		frappe.get_doc(
			{
				"doctype": "FCRM Note",
				"title": get_title(column),
				"content": f"<p>{escape_html(text)}</p>",
				"reference_doctype": "CRM Lead",
				"reference_docname": lead,
			}
		).insert()
	return len(notes)


def get_pending_notes(doc, column: str) -> list[tuple[str, str]]:
	"""(lead, text) for each imported lead with a value in the column and no note from it yet."""
	values = get_column_values(doc, column)
	logs = frappe.get_all(
		"Data Import Log",
		filters={"data_import": doc.name, "success": 1, "docname": ("is", "set")},
		fields=["docname", "row_indexes"],
		order_by="log_index",
	)
	noted = get_leads_with_note([log.docname for log in logs], get_title(column))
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
	values = {}
	for row in import_file.data:
		text = get_text(row.data[index]) if index < len(row.data) else ""
		if text:
			values[row.row_number] = text
	return values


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


def get_text(value) -> str:
	"""A cell as the sheet shows it: spreadsheets read 12 as 12.0 and a date as a midnight datetime."""
	if value is None:
		return ""
	if isinstance(value, float) and value.is_integer():
		return str(int(value))
	if isinstance(value, datetime.datetime) and value.time() == datetime.time():
		return str(value.date())
	return str(value).strip()


def get_title(column: str) -> str:
	return column[:TITLE_LENGTH]
