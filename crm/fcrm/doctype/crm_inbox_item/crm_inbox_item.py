# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe.model.document import Document


class CRMInboxItem(Document):
	"""One lead or deal in one user's Inbox (no user is Unassigned), or one Unmatched sender (no reference).

	`crm.api.inbox.writers` and `crm.api.inbox.unmatched` write it.
	"""

	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		is_discarded: DF.Check
		is_read: DF.Check
		last_channel: DF.Literal["Email", "WhatsApp", "Call"]
		last_message_at: DF.Datetime | None
		last_preview: DF.SmallText | None
		last_source_doctype: DF.Link | None
		last_source_name: DF.DynamicLink | None
		reference_doctype: DF.Link | None
		reference_name: DF.DynamicLink | None
		sender: DF.Data | None
		sender_name: DF.Data | None
		snoozed_until: DF.Datetime | None
		status: DF.Literal["Open", "Snoozed", "Done"]
		until_reply: DF.Check
		user: DF.Link | None
	# end: auto-generated types

	pass


def on_doctype_update():
	frappe.db.add_index("CRM Inbox Item", ["user", "status", "last_message_at"])
	frappe.db.add_index("CRM Inbox Item", ["reference_doctype", "reference_name"])
	# the "all" scope and the snooze job read one status across users, newest first
	frappe.db.add_index("CRM Inbox Item", ["status", "last_message_at"])
	# Unmatched: a link or a late-linked call rebuilds one sender's rows
	frappe.db.add_index("CRM Inbox Item", ["sender"])
