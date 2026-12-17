import frappe
from frappe.utils import cint

from crm.api.search.activity import ACTIVITY_MIN_LENGTH, find_activity
from crm.api.search.records import (
	MAX_RECORD_LIMIT,
	RECORD_LIMIT,
	RECORD_MIN_LENGTH,
	check_searchable,
	find_corrected_records,
	find_records,
	with_short_content,
)


# POST too: a list of doctypes does not fit a query string
@frappe.whitelist(methods=["GET", "POST"])
@frappe.read_only()
def search_records(
	query: str, doctypes: list[str] | None = None, limit: int = RECORD_LIMIT, suggest: bool = False
) -> list[dict]:
	"""Find the records the user can read whose fields hold the text, newest first.

	query: the text to look for, such as a name, an email or a phone fragment; under 2 characters
	returns nothing.
	doctypes: search only these doctypes, such as ["CRM Deal"]; default every doctype that opens in
	CRM. A doctype that does not exist or does not open in CRM raises DoesNotExistError; one the
	user cannot read gives no rows.
	limit: rows per doctype, 1 to 20; default 5. Other doctypes give at most twice `limit` in all.

	Returns one row per record: `doctype`, `name` (opens it) and `title`. CRM Lead, CRM Deal,
	Contact and CRM Organization rows add the fields searched, by field name: lead_name,
	organization, email, mobile_no (CRM Lead); organization, email, mobile_no (CRM Deal);
	full_name, email_id, mobile_no and company_name, the contact's organization (Contact);
	organization_name, website (CRM Organization).
	Rows of other doctypes come from Frappe's global search, from 3 characters and only for the
	doctypes in Global Search Settings, and add `content`: the indexed text around the match, at
	most 200 characters.
	suggest: true to search a close spelling when the text finds no record, such as "sharma" for
	"sharmma"; default false. Only words of letters are corrected, by one edit, never an ID, a number,
	an email or a phone number. The rows found then each add `corrected_query`, the text they hold.
	"""
	query = (query or "").strip()
	if doctypes is not None:
		check_searchable(doctypes)
	limit = max(1, min(cint(limit), MAX_RECORD_LIMIT))
	if len(query) < RECORD_MIN_LENGTH:
		return []
	rows = find_records(query, doctypes, limit)
	if not rows and suggest:
		rows = find_corrected_records(query, doctypes, limit)
	return [with_short_content(row, row.get("corrected_query") or query) for row in rows]


@frappe.whitelist(methods=["GET"])
def search_activity(query: str) -> list[dict]:
	"""Find comments, notes and emails that match the query, at most 5.

	query: the text to look for; under 3 characters returns nothing.

	Returns one row per readable record: `parent_doctype`, `parent_name` and `parent_title` (the
	record it opens), `source_doctype` and `source_name` (the comment, note or email), `title`,
	`snippet` and `hash` (the timeline row to scroll to). `route` and `route_name` are deprecated.
	"""
	query = (query or "").strip()
	return find_activity(query) if len(query) >= ACTIVITY_MIN_LENGTH else []
