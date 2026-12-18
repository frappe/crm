from frappe.utils import add_days, now_datetime

from crm.api.inbox.unmatched.rows import add_row
from crm.api.inbox.unmatched.sources import UnlinkedMessages

BACKFILL_DAYS = 14


def execute():
	"""Unmatched rows for the last 14 days of messages on no lead or deal, oldest first.

	Auto-replies cannot be told apart here (the flag is not stored), so some may get a row.
	"""
	created = set()
	for message in UnlinkedMessages(since=add_days(now_datetime(), -BACKFILL_DAYS)).get_all():
		for user in message.users:
			if name := add_row(user, message):
				created.add(name)
	print(f"Unmatched Inbox rows backfilled: {len(created)}")
