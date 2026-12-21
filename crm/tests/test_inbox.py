from unittest.mock import patch

import frappe
from frappe.desk.form.assign_to import remove as unassign
from frappe.tests import IntegrationTestCase
from frappe.utils import add_days, add_to_date, now_datetime

from crm.api.activity.interactions import record
from crm.api.inbox.writers import return_snoozed
from crm.api.lead.conversion import convert
from crm.patches.v1_0.backfill_inbox_item_senders import execute as backfill_senders
from crm.patches.v1_0.backfill_inbox_items import execute as backfill
from crm.tests import requires_whatsapp
from crm.tests.test_home import AGENT, MANAGER, make_user
from crm.tests.test_interactions import (
	at,
	make_call_log,
	make_communication,
	make_deal,
	make_lead,
	make_whatsapp_message,
	make_whatsapp_recipient,
)
from crm.tests.test_reply_alerts import assign_to

ITEM = "CRM Inbox Item"


def items(**filters) -> list:
	return frappe.get_all(
		ITEM,
		filters=filters,
		fields=[
			"name",
			"user",
			"reference_doctype",
			"reference_name",
			"status",
			"is_read",
			"last_channel",
			"last_message_at",
			"last_source_doctype",
			"last_source_name",
			"snoozed_until",
			"until_reply",
			"sender",
			"sender_name",
		],
		order_by="user",
	)


class InboxTestCase(IntegrationTestCase):
	def setUp(self):
		make_user(AGENT, "Sales User")
		make_user(MANAGER, "Sales User", "Sales Manager")
		self.lead = make_lead()

	def items(self, doctype="CRM Lead", name=None):
		return items(reference_doctype=doctype, reference_name=name or self.lead)


class TestInboxWriters(InboxTestCase):
	def test_inbound_email_opens_an_unread_item_for_each_assignee(self):
		assign_to("CRM Lead", self.lead, AGENT, MANAGER)
		email = make_communication("CRM Lead", self.lead, "Received", at(0))

		rows = self.items()
		self.assertEqual([row.user for row in rows], [AGENT, MANAGER])
		for row in rows:
			self.assertEqual((row.status, row.is_read, row.last_channel), ("Open", 0, "Email"))
			self.assertEqual((row.last_source_doctype, row.last_source_name), ("Communication", email.name))
			self.assertEqual(row.last_message_at, at(0))

	def test_owner_holds_the_item_without_assignees_else_unassigned(self):
		make_communication("CRM Lead", self.lead, "Received", at(0))
		self.assertEqual([row.user for row in self.items()], [None])

		other = make_lead()
		frappe.db.set_value("CRM Lead", other, "lead_owner", AGENT)
		make_communication("CRM Lead", other, "Received", at(0))
		self.assertEqual([row.user for row in self.items(name=other)], [AGENT])

	def test_new_inbound_reopens_done_and_ends_snooze(self):
		assign_to("CRM Lead", self.lead, AGENT)
		make_communication("CRM Lead", self.lead, "Received", at(0))
		name = self.items()[0].name
		frappe.db.set_value(ITEM, name, {"status": "Snoozed", "until_reply": 1, "is_read": 1})

		make_communication("CRM Lead", self.lead, "Received", at(10))

		row = self.items()[0]
		self.assertEqual((row.name, row.status, row.is_read, row.until_reply), (name, "Open", 0, 0))
		self.assertEqual(row.last_message_at, at(10))

	def test_sent_email_clears_the_item_for_every_holder(self):
		assign_to("CRM Lead", self.lead, AGENT, MANAGER)
		make_communication("CRM Lead", self.lead, "Received", at(0))
		make_communication("CRM Lead", self.lead, "Sent", at(5))
		self.assertEqual({row.status for row in self.items()}, {"Done"})

	def test_reply_older_than_the_latest_inbound_does_not_clear(self):
		make_communication("CRM Lead", self.lead, "Received", at(10))
		record("CRM Lead", self.lead, "Outbound", at(5))
		self.assertEqual(self.items()[0].status, "Open")

	def test_missed_call_asks_for_a_call_back_and_an_answered_call_clears(self):
		assign_to("CRM Lead", self.lead, AGENT)
		call = make_call_log(self.lead, status="No Answer", call_type="Incoming")
		row = self.items()[0]
		self.assertEqual((row.user, row.status, row.last_channel), (AGENT, "Open", "Call"))
		self.assertEqual(row.last_source_name, call.name)

		make_call_log(
			self.lead,
			status="Completed",
			call_type="Incoming",
			end_time=add_to_date(now_datetime(), minutes=1),
		)
		self.assertEqual(self.items()[0].status, "Done")

	def test_missed_call_linked_after_its_status_is_set(self):
		call = make_call_log(self.lead, status="Busy", call_type="Incoming", linked=True)
		call.links = []
		call.save(ignore_permissions=True)
		frappe.db.delete(ITEM, {"reference_name": self.lead})

		call.link_with_reference_doc("CRM Lead", self.lead)
		call.save(ignore_permissions=True)
		self.assertEqual(self.items()[0].last_channel, "Call")

	def test_outgoing_completed_call_clears(self):
		make_call_log(self.lead, status="No Answer", call_type="Incoming")
		make_call_log(self.lead, status="Completed", end_time=add_to_date(now_datetime(), minutes=1))
		self.assertEqual(self.items()[0].status, "Done")

	def test_other_call_updates_leave_the_item_alone(self):
		call = make_call_log(self.lead, status="No Answer", call_type="Incoming")
		frappe.db.set_value(ITEM, self.items()[0].name, "status", "Done")
		call.reload().save(ignore_permissions=True)
		self.assertEqual(self.items()[0].status, "Done")

	def test_timed_snooze_returns_and_until_reply_stays(self):
		assign_to("CRM Lead", self.lead, AGENT)
		make_communication("CRM Lead", self.lead, "Received", at(0))
		timed = self.items()[0].name
		frappe.db.set_value(ITEM, timed, {"status": "Snoozed", "snoozed_until": add_days(now_datetime(), -1)})
		other = make_lead()
		make_communication("CRM Lead", other, "Received", at(0))
		until_reply = self.items(name=other)[0].name
		frappe.db.set_value(ITEM, until_reply, {"status": "Snoozed", "until_reply": 1})

		return_snoozed()

		self.assertEqual(frappe.db.get_value(ITEM, timed, ["status", "is_read"]), ("Open", 0))
		self.assertEqual(frappe.db.get_value(ITEM, until_reply, "status"), "Snoozed")

	def test_open_items_follow_assignment_changes(self):
		assign_to("CRM Lead", self.lead, AGENT)
		make_communication("CRM Lead", self.lead, "Received", at(0))

		assign_to("CRM Lead", self.lead, MANAGER)
		self.assertEqual([row.user for row in self.items()], [AGENT, MANAGER])

		unassign("CRM Lead", self.lead, AGENT)
		rows = self.items()
		self.assertEqual([row.user for row in rows], [MANAGER])
		self.assertEqual((rows[0].status, rows[0].last_message_at), ("Open", at(0)))

	def test_unassigned_item_moves_to_the_first_assignee(self):
		make_communication("CRM Lead", self.lead, "Received", at(0))
		assign_to("CRM Lead", self.lead, AGENT)
		self.assertEqual([row.user for row in self.items()], [AGENT])

	def test_done_items_stay_per_person_when_assignees_change(self):
		assign_to("CRM Lead", self.lead, AGENT)
		make_communication("CRM Lead", self.lead, "Received", at(0))
		frappe.db.set_value(ITEM, self.items()[0].name, "status", "Done")
		assign_to("CRM Lead", self.lead, MANAGER)
		self.assertEqual([(row.user, row.status) for row in self.items()], [(AGENT, "Done")])

	def test_a_converted_leads_items_go_to_its_deal(self):
		frappe.db.set_value("CRM Lead", self.lead, "lead_owner", AGENT)
		make_communication("CRM Lead", self.lead, "Received", at(0))
		deal = convert(self.lead)

		self.assertEqual(self.items(), [])
		self.assertEqual([row.user for row in self.items("CRM Deal", deal)], [AGENT])

		make_communication("CRM Lead", self.lead, "Received", at(10))
		self.assertEqual(self.items(), [])
		self.assertEqual(self.items("CRM Deal", deal)[0].last_message_at, at(10))

	def test_deleting_the_record_deletes_its_items(self):
		make_communication("CRM Lead", self.lead, "Received", at(0))
		frappe.delete_doc("CRM Lead", self.lead, force=True, ignore_permissions=True)
		self.assertEqual(self.items(), [])

	def test_realtime_event_goes_to_each_holder_with_counts(self):
		assign_to("CRM Lead", self.lead, AGENT, MANAGER)
		# no pinned views of others' items: those get theirs too (test_inbox_views)
		with (
			patch("crm.api.inbox.realtime.get_shared_views", return_value=[]),
			patch("frappe.publish_realtime") as publish,
		):
			make_communication("CRM Lead", self.lead, "Received", at(0))
		events = [call for call in publish.call_args_list if call.args[0] == "crm_inbox_update"]
		self.assertEqual({call.kwargs["user"] for call in events}, {AGENT, MANAGER})
		message = events[0].args[1]
		self.assertEqual(len(message["items"]), 1)
		self.assertGreaterEqual(message["counts"]["inbox"], 1)

	def test_message_synced_after_the_reply_opens_nothing(self):
		record("CRM Lead", self.lead, "Outbound", at(10))
		make_communication("CRM Lead", self.lead, "Received", at(5))
		self.assertEqual(self.items(), [])

	def test_new_holder_with_an_older_done_item_gets_it_reopened(self):
		frappe.db.set_value("CRM Lead", self.lead, "lead_owner", MANAGER)
		make_communication("CRM Lead", self.lead, "Received", at(0))
		frappe.db.set_value(ITEM, self.items()[0].name, "status", "Done")
		assign_to("CRM Lead", self.lead, AGENT)
		make_communication("CRM Lead", self.lead, "Received", at(10))

		unassign("CRM Lead", self.lead, AGENT)

		rows = self.items()
		self.assertEqual([(row.user, row.status) for row in rows], [(MANAGER, "Open")])
		self.assertEqual(rows[0].last_message_at, at(10))

	def test_a_new_link_on_a_missed_call_leaves_the_old_records_item_alone(self):
		call = make_call_log(self.lead, status="No Answer", call_type="Incoming", linked=True)
		frappe.db.set_value(ITEM, self.items()[0].name, "status", "Done")
		deal = make_deal(make_lead())

		call.reload().link_with_reference_doc("CRM Deal", deal)
		call.save(ignore_permissions=True)

		self.assertEqual(self.items()[0].status, "Done")
		self.assertEqual(self.items("CRM Deal", deal)[0].status, "Open")

	def test_a_source_message_can_be_deleted(self):
		call = make_call_log(self.lead, status="No Answer", call_type="Incoming")
		frappe.delete_doc("CRM Call Log", call.name, ignore_permissions=True)
		self.assertEqual(len(self.items()), 1)

	def test_imports_write_no_items(self):
		frappe.flags.in_import = True
		self.addCleanup(setattr, frappe.flags, "in_import", False)
		make_communication("CRM Lead", self.lead, "Received", at(0))
		self.assertEqual(self.items(), [])

	def test_item_keeps_who_wrote_the_latest_message(self):
		make_communication("CRM Lead", self.lead, "Received", at(0))
		self.assertEqual(
			(self.items()[0].sender, self.items()[0].sender_name), ("customer@example.com", None)
		)

		email = make_communication("CRM Lead", self.lead, "Received", at(5), sender_full_name="Ana Silva")
		row = self.items()[0]
		self.assertEqual((row.last_source_name, row.sender_name), (email.name, "Ana Silva"))

	def test_a_new_holder_gets_the_sender_too(self):
		make_communication("CRM Lead", self.lead, "Received", at(0), sender_full_name="Ana Silva")
		assign_to("CRM Lead", self.lead, AGENT)
		self.assertEqual([(row.user, row.sender_name) for row in self.items()], [(AGENT, "Ana Silva")])

	def test_missed_call_names_the_records_person(self):
		make_call_log(self.lead, status="No Answer", call_type="Incoming")
		row = self.items()[0]
		self.assertEqual((row.sender, row.sender_name), ("+15550000001", "Interactions"))


@requires_whatsapp
class TestWhatsAppInbox(InboxTestCase):
	def test_incoming_message_opens_and_outgoing_clears(self):
		message = make_whatsapp_message(self.lead, "Incoming", at(0))
		row = self.items()[0]
		self.assertEqual(
			(row.last_channel, row.last_source_name, row.status), ("WhatsApp", message.name, "Open")
		)

		make_whatsapp_message(self.lead, "Outgoing", at(5))
		self.assertEqual(self.items()[0].status, "Done")

	def test_incoming_message_keeps_the_whatsapp_name_and_number(self):
		recipient = make_whatsapp_recipient()
		frappe.db.set_value("WA Profile", recipient["to"], "profile_name", "Ana Silva")
		make_whatsapp_message(self.lead, "Incoming", at(0), recipient=recipient)
		row = self.items()[0]
		self.assertEqual((row.sender, row.sender_name), ("+15550009999", "Ana Silva"))

		# WhatsApp gave no name: the profile holds the number as its name
		frappe.db.set_value("WA Profile", recipient["to"], "profile_name", "+15550009999")
		make_whatsapp_message(self.lead, "Incoming", at(5), recipient=recipient)
		row = self.items()[0]
		self.assertEqual((row.sender, row.sender_name), ("+15550009999", None))


class TestInboxBackfill(InboxTestCase):
	def test_records_awaiting_a_reply_in_the_last_14_days_get_open_items(self):
		recent, old = self.lead, make_lead()
		now = now_datetime()
		for name, when in ((recent, add_days(now, -2)), (old, add_days(now, -20))):
			make_communication("CRM Lead", name, "Received", when)
		frappe.db.delete(ITEM, {"reference_name": ("in", [recent, old])})

		backfill()

		rows = self.items()
		self.assertEqual(
			[(row.status, row.last_channel, row.is_read) for row in rows], [("Open", "Email", 0)]
		)
		self.assertEqual(self.items(name=old), [])

		backfill()
		self.assertEqual(len(self.items()), 1)

	def test_open_items_get_the_sender_of_their_latest_message(self):
		make_communication("CRM Lead", self.lead, "Received", at(0), sender_full_name="Ana Silva")
		call = make_call_log(make_lead(), status="No Answer", call_type="Incoming")
		frappe.db.set_value(ITEM, {"name": ("is", "set")}, {"sender": None, "sender_name": None})

		backfill_senders()

		row = self.items()[0]
		self.assertEqual((row.sender, row.sender_name), ("customer@example.com", "Ana Silva"))
		call_row = items(last_source_name=call.name)[0]
		self.assertEqual((call_row.sender, call_row.sender_name), ("+15550000001", "Interactions"))
