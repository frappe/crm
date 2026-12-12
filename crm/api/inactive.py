from typing import Literal

import frappe
from frappe.utils import get_datetime, now_datetime

from crm.api.inactive_query import InactiveRecords


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_inactive_records(
	doctype: Literal["CRM Deal", "CRM Lead"] = "CRM Deal",
	days: int = 14,
	min_deal_value: float | None = None,
	limit: int = 20,
	start: int = 0,
) -> dict:
	"""Return open deals or leads idle for `days` days, oldest activity first.

	The list is complete and final for the arguments given: it is already limited to open
	records, to deals worth more than `min_deal_value` and to records idle for `days` days,
	so it needs no cross-check. Returns {total, records}: total counts every match, and
	records holds up to `limit` of them. A deal row has its fields name, organization,
	status, deal_value and deal_owner; a lead row has name, lead_name, organization, status
	and lead_owner. Each row adds two computed values that are not fields:
	last_activity_date and days_without_activity.
	Open means a status of type Open, Ongoing or On Hold, and for leads not converted. Activity
	is what the record's timeline shows: its creation, changes, comments, emails, calls, notes,
	tasks and attachments, and for a deal also those of its source lead.
	doctype: "CRM Deal" or "CRM Lead".
	days: the number of days without activity that makes a record inactive.
	min_deal_value: only deals with a deal_value above this; ignored for leads.
	limit: the number of records to return.
	start: the number of records to skip, for the next page.
	"""
	query = InactiveRecords(doctype, days, min_deal_value)
	now = now_datetime()
	records = []
	for row in query.page(limit, start):
		last = get_datetime(row.pop("last_activity"))
		row.update({"last_activity_date": str(last.date()), "days_without_activity": (now - last).days})
		records.append(row)
	return {"total": query.count(), "records": records}
