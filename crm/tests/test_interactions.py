from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import add_to_date, extract_email_id, get_datetime

from crm.api.activity.interactions import record
from crm.patches.v1_0.backfill_interaction_timestamps import execute as backfill
from crm.patches.v1_0.backfill_whatsapp_interaction_timestamps import execute as backfill_whatsapp
from crm.tests import requires_whatsapp

T0 = get_datetime("2026-01-01 10:00:00")


def at(minutes: int):
	return add_to_date(T0, minutes=minutes)


class TestInteractions(IntegrationTestCase):
	def setUp(self):
		self.lead = make_lead()

	def state(self, doctype="CRM Lead", name=None):
		return get_state(doctype, name or self.lead)

	def test_inbound_sets_awaiting(self):
		record("CRM Lead", self.lead, "Inbound", at(0))
		self.assertEqual(self.state().last_inbound_at, at(0))
		self.assertEqual(self.state().awaiting_reply_since, at(0))

	def test_outbound_clears_awaiting(self):
		record("CRM Lead", self.lead, "Inbound", at(0))
		record("CRM Lead", self.lead, "Outbound", at(5))
		self.assertEqual(self.state().last_outbound_at, at(5))
		self.assertIsNone(self.state().awaiting_reply_since)

	def test_newer_inbound_after_outbound_sets_awaiting_again(self):
		record("CRM Lead", self.lead, "Outbound", at(5))
		record("CRM Lead", self.lead, "Inbound", at(10))
		self.assertEqual(self.state().awaiting_reply_since, at(10))

	def test_older_timestamp_is_ignored(self):
		record("CRM Lead", self.lead, "Inbound", at(10))
		record("CRM Lead", self.lead, "Inbound", at(0))
		record("CRM Lead", self.lead, "Outbound", at(5))
		state = self.state()
		self.assertEqual(state.last_inbound_at, at(10))
		self.assertEqual(state.awaiting_reply_since, at(10))

	def test_does_not_touch_modified(self):
		modified = frappe.db.get_value("CRM Lead", self.lead, "modified")
		record("CRM Lead", self.lead, "Inbound", at(0))
		self.assertEqual(frappe.db.get_value("CRM Lead", self.lead, "modified"), modified)

	def test_converted_lead_forwards_to_latest_deal(self):
		make_deal(self.lead)
		deal = make_deal(self.lead)
		frappe.db.set_value("CRM Lead", self.lead, "converted", 1)

		record("CRM Lead", self.lead, "Inbound", at(0))

		self.assertEqual(self.state().awaiting_reply_since, at(0))
		self.assertEqual(self.state("CRM Deal", deal).awaiting_reply_since, at(0))

	def test_unconverted_lead_does_not_forward(self):
		deal = make_deal(self.lead)
		record("CRM Lead", self.lead, "Inbound", at(0))
		self.assertIsNone(self.state("CRM Deal", deal).last_inbound_at)

	def test_other_doctypes_and_missing_records_are_ignored(self):
		record("ToDo", "anything", "Inbound", at(0))
		record("CRM Lead", "missing-lead", "Inbound", at(0))
		self.assertFalse(frappe.db.exists("CRM Lead", "missing-lead"))


class TestEmailInteractions(IntegrationTestCase):
	def setUp(self):
		self.lead = make_lead()

	def state(self):
		return get_state("CRM Lead", self.lead)

	def test_received_email_sets_awaiting(self):
		make_communication("CRM Lead", self.lead, "Received", at(0))
		self.assertEqual(self.state().awaiting_reply_since, at(0))

	def test_sent_email_clears_awaiting(self):
		make_communication("CRM Lead", self.lead, "Received", at(0))
		make_communication("CRM Lead", self.lead, "Sent", at(5))
		self.assertEqual(self.state().last_outbound_at, at(5))
		self.assertIsNone(self.state().awaiting_reply_since)

	def test_automated_message_is_ignored(self):
		make_communication("CRM Lead", self.lead, "Received", at(0))
		make_communication("CRM Lead", self.lead, "Sent", at(5), "Automated Message")
		state = self.state()
		self.assertIsNone(state.last_outbound_at)
		self.assertEqual(state.awaiting_reply_since, at(0))

	def test_email_sent_by_a_flow_is_not_a_reply(self):
		from frappe.core.doctype.communication.communication import Communication

		from crm.automation.actions import SendEmailToRecord

		frappe.db.set_value("CRM Lead", self.lead, "email", "customer@example.com")
		make_communication("CRM Lead", self.lead, "Received", at(0))
		with (
			patch.object(Communication, "get_outgoing_email_account", return_value=True),
			patch.object(Communication, "send_email"),
		):
			SendEmailToRecord().execute(frappe.get_doc("CRM Lead", self.lead), {"subject": "Thanks"}, {})
		state = self.state()
		self.assertIsNone(state.last_outbound_at)
		self.assertEqual(state.awaiting_reply_since, at(0))
		self.assertFalse(frappe.flags.crm_automated_email)

	def test_non_crm_reference_is_ignored(self):
		todo = frappe.get_doc({"doctype": "ToDo", "description": "interactions"}).insert()
		make_communication("ToDo", todo.name, "Received", at(0))
		self.assertIsNone(self.state().last_inbound_at)

	def test_email_sent_by_a_flow_goes_out_from_the_senders_email(self):
		from frappe.core.doctype.user.test_user import test_user

		from crm.automation.actions import SendEmailToRecord

		frappe.db.set_value("CRM Lead", self.lead, "email", "customer@example.com")
		with (
			test_user(roles=["Sales User"], generated_id=True) as sender,
			patch("frappe.core.doctype.communication.email.make") as make,
		):
			# a flow sends only as the user it runs for
			frappe.set_user(sender.name)
			self.addCleanup(frappe.set_user, "Administrator")
			result = SendEmailToRecord().execute(
				frappe.get_doc("CRM Lead", self.lead), {"subject": "Thanks", "sender": sender.name}, {}
			)

		self.assertEqual(extract_email_id(make.call_args.kwargs["sender"]), sender.email)
		self.assertEqual(result["sender"], sender.email)

	def test_email_sent_by_a_flow_as_administrator_goes_out_from_the_outgoing_account(self):
		from crm.automation.actions import SendEmailToRecord

		frappe.db.set_value("CRM Lead", self.lead, "email", "customer@example.com")
		with patch("frappe.core.doctype.communication.email.make") as make:
			SendEmailToRecord().execute(
				frappe.get_doc("CRM Lead", self.lead), {"subject": "Thanks", "sender": "Administrator"}, {}
			)

		self.assertEqual(make.call_args.kwargs["sender"], "Administrator")

	def test_flow_notification_names_users_by_email(self):
		from frappe.core.doctype.user.test_user import test_user

		from crm.automation.actions import SendCRMNotification

		lead = frappe.get_doc("CRM Lead", self.lead)
		with test_user(roles=["Sales User"], generated_id=True) as user:
			detail = SendCRMNotification().execute(
				lead, {"recipients": [user.name, "Administrator"], "notification_text": "Hi"}, {}
			)

		self.assertEqual(detail, f"Notified {user.email}, Administrator")

	def test_reply_alert_finds_the_sender_by_email(self):
		from frappe.core.doctype.user.test_user import test_user

		from crm.utils import _email_reply

		with test_user(roles=["Sales User"], generated_id=True) as user:
			email = frappe.get_doc(
				doctype="Communication", subject="Hi", sender=f"Someone <{user.email.upper()}>"
			)

			self.assertEqual(_email_reply(email).sender_user, user.name)


class TestWhatsAppInteractions(IntegrationTestCase):
	def setUp(self):
		self.lead = make_lead()

	def state(self):
		return get_state("CRM Lead", self.lead)

	def test_incoming_message_sets_awaiting(self):
		make_whatsapp_message(self.lead, "Incoming", at(0))
		self.assertEqual(self.state().awaiting_reply_since, at(0))

	def test_outgoing_message_clears_awaiting(self):
		make_whatsapp_message(self.lead, "Incoming", at(0))
		make_whatsapp_message(self.lead, "Outgoing", at(5))
		self.assertEqual(self.state().last_outbound_at, at(5))
		self.assertIsNone(self.state().awaiting_reply_since)

	def test_reaction_is_ignored(self):
		make_whatsapp_message(self.lead, "Incoming", at(0), reaction="👍")
		self.assertIsNone(self.state().last_inbound_at)

	def test_removed_reaction_is_ignored(self):
		"""Removing a reaction stores an empty one: it is no reply and does not clear the Inbox."""
		make_whatsapp_message(self.lead, "Incoming", at(0))
		make_whatsapp_message(self.lead, "Outgoing", at(5), reaction="")
		make_whatsapp_message(self.lead, "Incoming", at(8), reaction="")
		self.assertIsNone(self.state().last_outbound_at)
		self.assertEqual(self.state().last_inbound_at, at(0))
		self.assertEqual(self.state().awaiting_reply_since, at(0))

	def test_incoming_message_counts_from_when_it_arrived(self):
		"""The webhook's `timestamp` is in the server's time zone, here 5.5 hours behind the site's."""
		make_whatsapp_message(self.lead, "Outgoing", at(0))
		make_whatsapp_message(self.lead, "Incoming", at(10), timestamp=at(10 - 330))
		self.assertEqual(self.state().awaiting_reply_since, at(10))


class TestCallInteractions(IntegrationTestCase):
	def setUp(self):
		self.lead = make_lead()
		record("CRM Lead", self.lead, "Inbound", at(0))

	def state(self):
		return get_state("CRM Lead", self.lead)

	def test_completed_outgoing_call_clears_awaiting(self):
		make_call_log(self.lead, end_time=at(5))
		self.assertEqual(self.state().last_outbound_at, at(5))
		self.assertIsNone(self.state().awaiting_reply_since)

	def test_call_linked_by_integration_counts(self):
		make_call_log(self.lead, end_time=at(5), linked=True)
		self.assertIsNone(self.state().awaiting_reply_since)

	def test_call_completed_on_update_counts(self):
		call = make_call_log(self.lead, status="Ringing", end_time=at(5))
		self.assertEqual(self.state().awaiting_reply_since, at(0))
		call.status = "Completed"
		call.save()
		self.assertIsNone(self.state().awaiting_reply_since)

	def test_incoming_or_unanswered_call_is_ignored(self):
		make_call_log(self.lead, call_type="Incoming", end_time=at(5))
		make_call_log(self.lead, status="No Answer", end_time=at(5))
		self.assertIsNone(self.state().last_outbound_at)
		self.assertEqual(self.state().awaiting_reply_since, at(0))


class TestBackfillInteractions(IntegrationTestCase):
	def test_backfill_from_email_history(self):
		replied = make_lead()
		make_communication("CRM Lead", replied, "Received", at(0))
		make_communication("CRM Lead", replied, "Sent", at(5))

		converted = make_lead()
		deal = make_deal(converted)
		frappe.db.set_value("CRM Lead", converted, "converted", 1)
		make_communication("CRM Lead", converted, "Received", at(10))
		make_communication("CRM Lead", converted, "Sent", at(20), "Automated Message")

		reset_interactions()
		backfill()

		self.assertIsNone(frappe.db.get_value("CRM Lead", replied, "awaiting_reply_since"))
		self.assertEqual(frappe.db.get_value("CRM Lead", replied, "last_outbound_at"), at(5))
		self.assertEqual(frappe.db.get_value("CRM Lead", converted, "awaiting_reply_since"), at(10))
		self.assertEqual(frappe.db.get_value("CRM Deal", deal, "awaiting_reply_since"), at(10))
		self.assertIsNone(frappe.db.get_value("CRM Deal", deal, "last_outbound_at"))

	@requires_whatsapp
	def test_whatsapp_backfill_merges_with_email_history(self):
		lead = make_lead()
		make_communication("CRM Lead", lead, "Received", at(0))
		make_whatsapp_message(lead, "Outgoing", at(5))
		make_whatsapp_message(lead, "Incoming", at(3), reaction="👍")
		make_whatsapp_message(lead, "Incoming", at(10), submit=False)

		reset_interactions()
		backfill()
		backfill_whatsapp()

		state = get_state("CRM Lead", lead)
		self.assertEqual(state.last_inbound_at, at(0))
		self.assertEqual(state.last_outbound_at, at(5))
		self.assertIsNone(state.awaiting_reply_since)


def make_lead() -> str:
	return frappe.get_doc({"doctype": "CRM Lead", "first_name": "Interactions"}).insert().name


def make_deal(lead: str) -> str:
	deal = frappe.get_doc({"doctype": "CRM Deal", "lead": lead})
	deal.flags.ignore_mandatory = True
	return deal.insert().name


def make_communication(
	doctype,
	name,
	sent_or_received,
	date,
	communication_type="Communication",
	sender_full_name=None,
	subject="Interactions",
):
	return frappe.get_doc(
		{
			"doctype": "Communication",
			"communication_type": communication_type,
			"communication_medium": "Email",
			"sent_or_received": sent_or_received,
			"communication_date": date,
			"subject": subject,
			"content": "Hello",
			"sender": "customer@example.com",
			"sender_full_name": sender_full_name,
			"reference_doctype": doctype,
			"reference_name": name,
		}
	).insert(ignore_permissions=True)


def get_state(doctype: str, name: str):
	return frappe.db.get_value(
		doctype, name, ["last_inbound_at", "last_outbound_at", "awaiting_reply_since"], as_dict=True
	)


def make_whatsapp_message(
	lead: str, direction: str, received_at, reaction=None, submit=True, timestamp=None, recipient=None
):
	message = frappe.get_doc(
		{
			"doctype": "WA Message",
			"direction": direction,
			"status": "Sent",
			"message": "Hello",
			"reaction": reaction,
			"timestamp": timestamp or received_at,
			"reference_doctype": "CRM Lead",
			"reference_docname": lead,
			**(recipient or make_whatsapp_recipient()),
		}
	)
	message.flags.ignore_permissions = True
	with patch.object(type(message), "_send"), IntegrationTestCase.freeze_time(received_at):
		message.submit() if submit else message.insert()
	return message


def make_whatsapp_recipient() -> dict:
	account = frappe.get_doc(
		{
			"doctype": "WA Account",
			"account_name": f"_Test Interactions {frappe.generate_hash(length=5)}",
			"app": "crm",
			"status": "Active",
			"phone_id": frappe.generate_hash(length=8),
		}
	).insert()
	profile = frappe.get_doc(
		{"doctype": "WA Profile", "whatsapp_account": account.name, "phone_number": "+15550009999"}
	).insert()
	return {"whatsapp_account": account.name, "to": profile.name}


def make_call_log(lead, status="Completed", call_type="Outgoing", end_time=None, linked=False):
	call = frappe.get_doc(
		{
			"doctype": "CRM Call Log",
			"type": call_type,
			"status": status,
			"from": "+15550000001",
			"to": "+15550000002",
			"end_time": end_time,
		}
	)
	if linked:
		call.link_with_reference_doc("CRM Lead", lead)
	else:
		call.update({"reference_doctype": "CRM Lead", "reference_docname": lead})
	return call.insert(ignore_permissions=True)


def reset_interactions():
	for doctype in ("CRM Lead", "CRM Deal"):
		frappe.db.set_value(
			doctype,
			{"name": ["is", "set"]},
			{"last_inbound_at": None, "last_outbound_at": None, "awaiting_reply_since": None},
			update_modified=False,
		)
