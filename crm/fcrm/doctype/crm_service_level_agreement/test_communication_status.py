# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

from datetime import time

import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import add_to_date, get_datetime, now_datetime, set_request

from crm.api.interactions import record

WEEKDAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")


class TestCommunicationStatus(IntegrationTestCase):
	"""Messages and calls change communication_status without a save; the SLA must still follow it."""

	def setUp(self):
		frappe.db.set_single_value("FCRM Settings", "auto_mark_replied_on_response", 1)
		frappe.db.set_single_value("FCRM Settings", "auto_reopen_on_new_communication", 1)
		for status in ("Open", "Replied"):
			if not frappe.db.exists("CRM Communication Status", status):
				frappe.get_doc({"doctype": "CRM Communication Status", "status": status}).insert()

	def tearDown(self):
		frappe.db.rollback()

	def test_sent_email_fulfils_first_response(self):
		lead = create_lead(create_sla())

		send_email(lead, "Sent")

		saved = get_sla_fields(lead)
		self.assertEqual(saved.communication_status, "Replied")
		self.assertIsNotNone(saved.first_responded_on)
		self.assertEqual(saved.sla_status, "Fulfilled")

	def test_sent_email_on_deal_fulfils_first_response(self):
		deal = frappe.get_doc(
			{
				"doctype": "CRM Deal",
				"sla": create_sla(apply_on="CRM Deal").name,
				"communication_status": "Open",
			}
		).insert()

		send_email(deal, "Sent")

		self.assertEqual(frappe.db.get_value("CRM Deal", deal.name, "sla_status"), "Fulfilled")

	def test_rolling_sla_follows_email_conversation(self):
		lead = create_lead(create_sla(rolling_responses=1))

		send_email(lead, "Sent")
		lead.reload()
		self.assertEqual(len(lead.rolling_responses), 1)
		self.assertEqual(lead.rolling_responses[0].status, "Fulfilled")
		self.assertEqual(lead.sla_status, "Fulfilled")
		first_deadline = get_datetime(lead.response_by)

		send_email(lead, "Received")
		lead.reload()
		self.assertEqual(lead.communication_status, "Open")
		self.assertEqual(lead.sla_status, "Rolling Response Due")
		self.assertGreater(get_datetime(lead.response_by), first_deadline)

	def test_older_message_synced_late_keeps_status(self):
		lead = create_lead(create_sla())
		now = now_datetime()
		record("CRM Lead", lead.name, "Outbound", now, status_source="Email")

		record("CRM Lead", lead.name, "Inbound", add_to_date(now, minutes=-5), status_source="Email")

		self.assertEqual(frappe.db.get_value("CRM Lead", lead.name, "communication_status"), "Replied")

	def test_logged_call_is_not_a_reply(self):
		"""Only a call the telephony provider verified counts (see test_sla_call_response)."""
		lead = create_lead(create_sla())

		frappe.get_doc(
			{
				"doctype": "CRM Call Log",
				"type": "Outgoing",
				"status": "Completed",
				"from": "+15550000001",
				"to": "+15550000002",
				"reference_doctype": "CRM Lead",
				"reference_docname": lead.name,
			}
		).insert(ignore_permissions=True)

		self.assertEqual(get_sla_fields(lead).communication_status, "Open")
		self.assertEqual(get_sla_fields(lead).sla_status, "First Response Due")

	def test_sent_email_records_who_set_the_status(self):
		lead = create_lead(create_sla())

		send_email(lead, "Sent")

		source = get_status_source(lead)
		self.assertEqual(source.communication_status_source, "Email")
		self.assertEqual(source.communication_status_set_by, frappe.session.user)
		self.assertIsNotNone(source.communication_status_set_on)

	def test_received_email_records_no_user(self):
		lead = create_lead(create_sla())
		send_email(lead, "Sent")

		send_email(lead, "Received")

		source = get_status_source(lead)
		self.assertEqual(source.communication_status_source, "Email")
		self.assertIsNone(source.communication_status_set_by)

	def test_source_is_recorded_without_an_sla(self):
		lead = frappe.get_doc(
			{"doctype": "CRM Lead", "first_name": "No SLA Lead", "communication_status": "Open"}
		).insert()

		record("CRM Lead", lead.name, "Outbound", status_source="WhatsApp", user="Administrator")

		source = get_status_source(lead)
		self.assertEqual(frappe.db.get_value("CRM Lead", lead.name, "communication_status"), "Replied")
		self.assertEqual(source.communication_status_source, "WhatsApp")
		self.assertEqual(source.communication_status_set_by, "Administrator")

	def test_hand_change_records_manual(self):
		lead = create_lead(create_sla())
		send_email(lead, "Sent")
		lead.reload()

		lead.communication_status = "Open"
		lead.save()

		source = get_status_source(lead)
		self.assertEqual(source.communication_status_source, "Manual")
		self.assertEqual(source.communication_status_set_by, frappe.session.user)

	def test_save_without_a_status_change_keeps_the_source(self):
		lead = create_lead(create_sla())
		send_email(lead, "Sent")
		lead.reload()

		lead.first_name = "Renamed Lead"
		lead.save()

		self.assertEqual(get_status_source(lead).communication_status_source, "Email")

	def test_save_keeps_sla_and_source_fields(self):
		lead = create_lead(create_sla())
		deal = frappe.get_doc(
			{
				"doctype": "CRM Deal",
				"sla": create_sla(apply_on="CRM Deal").name,
				"communication_status": "Open",
			}
		).insert()

		for doc in (lead, deal):
			doc = frappe.get_doc(doc.doctype, doc.name)
			doc.update(
				{
					"first_responded_on": add_to_date(now_datetime(), minutes=-5),
					"first_response_time": 10,
					"sla_status": "Fulfilled",
					"communication_status_set_by": "Administrator",
				}
			)
			doc.save()

			saved = get_sla_fields(doc)
			self.assertIsNone(saved.first_responded_on)
			self.assertEqual(saved.sla_status, "First Response Due")
			self.assertIsNone(get_status_source(doc).communication_status_set_by)

	def test_insert_in_a_request_drops_sent_sla_and_source_fields(self):
		sla = create_sla().name
		set_request(method="POST", path="/api/resource/CRM Lead")
		self.addCleanup(delattr, frappe.local, "request")

		lead = frappe.get_doc(
			{"doctype": "CRM Lead", "first_name": "Forged", "sla": sla, **forged_fields()}
		).insert()
		deal = frappe.get_doc({"doctype": "CRM Deal", **forged_fields()}).insert()

		for doc in (lead, deal):
			self.assertIsNone(get_sla_fields(doc).first_responded_on)
			self.assertIsNone(get_status_source(doc).communication_status_set_by)
			self.assertFalse(frappe.get_all("CRM Rolling Response Time", filters={"parent": doc.name}))
		self.assertEqual(get_sla_fields(lead).sla_status, "First Response Due")
		self.assertFalse(get_sla_fields(deal).sla_status)

	def test_insert_outside_a_request_keeps_the_sent_fields(self):
		lead = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Imported", **forged_fields()}).insert()

		self.assertEqual(get_sla_fields(lead).sla_status, "Fulfilled")
		self.assertEqual(get_status_source(lead).communication_status_set_by, "Administrator")

	def test_converted_deal_keeps_the_leads_sla_fields_only(self):
		from crm.fcrm.doctype.crm_lead.crm_lead import convert_to_deal

		lead = create_lead(create_sla())
		send_email(lead, "Sent")
		lead.reload()

		deal = convert_to_deal(
			lead.name, deal={"sla_status": "Failed", "communication_status_set_by": "Guest"}
		)

		self.assertEqual(frappe.db.get_value("CRM Deal", deal, "sla_status"), lead.sla_status)
		self.assertEqual(
			frappe.db.get_value("CRM Deal", deal, "communication_status_set_by"),
			lead.communication_status_set_by,
		)

	def test_save_keeps_rolling_responses(self):
		lead = create_lead(create_sla(rolling_responses=1))
		send_email(lead, "Sent")
		lead.reload()
		stored = [(row.name, row.status) for row in lead.rolling_responses]

		lead.rolling_responses[0].status = "Failed"
		lead.append("rolling_responses", {"responded_on": now_datetime(), "status": "Fulfilled"})
		lead.save()

		lead.reload()
		self.assertEqual([(row.name, row.status) for row in lead.rolling_responses], stored)

	def test_save_without_an_sla_keeps_sla_status(self):
		lead = frappe.get_doc({"doctype": "CRM Lead", "first_name": "No SLA Lead"}).insert()

		lead.sla_status = "Fulfilled"
		lead.save()

		self.assertFalse(frappe.db.get_value("CRM Lead", lead.name, "sla_status"))


def create_sla(apply_on="CRM Lead", rolling_responses=0):
	return frappe.get_doc(
		{
			"doctype": "CRM Service Level Agreement",
			"sla_name": f"Email Response SLA {apply_on} {rolling_responses}",
			"apply_on": apply_on,
			"enabled": 1,
			"rolling_responses": rolling_responses,
			"priorities": [{"priority": "Open", "default_priority": 1, "first_response_time": 3600}],
			"working_hours": [
				{"workday": day, "start_time": time(0, 0), "end_time": time(23, 59, 59)} for day in WEEKDAYS
			],
		}
	).insert()


def create_lead(sla):
	return frappe.get_doc(
		{
			"doctype": "CRM Lead",
			"first_name": "Email Response Lead",
			"email": "email.response@example.com",
			"sla": sla.name,
			"communication_status": "Open",
		}
	).insert()


def send_email(doc, sent_or_received):
	frappe.get_doc(
		{
			"doctype": "Communication",
			"communication_type": "Communication",
			"communication_medium": "Email",
			"sent_or_received": sent_or_received,
			"subject": f"Email {sent_or_received}",
			"reference_doctype": doc.doctype,
			"reference_name": doc.name,
		}
	).insert(ignore_permissions=True)


def get_sla_fields(doc):
	return frappe.db.get_value(
		doc.doctype,
		doc.name,
		["communication_status", "first_responded_on", "sla_status"],
		as_dict=True,
	)


def get_status_source(doc):
	return frappe.db.get_value(
		doc.doctype,
		doc.name,
		["communication_status_source", "communication_status_set_by", "communication_status_set_on"],
		as_dict=True,
	)


def forged_fields() -> dict:
	return {
		"first_responded_on": add_to_date(now_datetime(), minutes=-5),
		"first_response_time": 10,
		"sla_status": "Fulfilled",
		"communication_status_set_by": "Administrator",
		"rolling_responses": [{"responded_on": now_datetime(), "status": "Fulfilled"}],
	}
