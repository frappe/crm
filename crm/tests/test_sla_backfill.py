# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

from datetime import datetime
from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from crm.fcrm.doctype.crm_service_level_agreement.test_crm_service_level_agreement import (
	create_test_sla_with_priorities,
)
from crm.integrations.sla_backfill import credit_past_call_responses
from crm.tests.test_sla_call_response import (
	AGENT_NUMBER,
	LEAD_NUMBER,
	first_responded_on,
	make_contact,
	make_deal,
	make_lead,
)

BEFORE_SLA = datetime(2024, 1, 1, 9, 30, 0)
IN_TIME = datetime(2024, 1, 1, 10, 30, 0)
LATE = datetime(2024, 1, 1, 12, 0, 0)


class TestSLABackfill(IntegrationTestCase):
	def setUp(self):
		frappe.db.set_single_value("System Settings", "country", "India")
		frappe.db.set_single_value("FCRM Settings", "sla_min_call_seconds", 30)
		self.lead_sla = create_test_sla_with_priorities(sla_name="Backfill Lead SLA")
		self.deal_sla = create_test_sla_with_priorities(sla_name="Backfill Deal SLA", apply_on="CRM Deal")
		commit = patch.object(frappe.db, "commit")
		commit.start()
		self.addCleanup(commit.stop)

	def tearDown(self):
		frappe.db.rollback()

	def test_call_in_time_turns_failed_lead_fulfilled(self):
		lead = failed_lead(self.lead_sla)
		make_past_call(lead, start_time=IN_TIME)

		credit_past_call_responses()

		self.assertEqual(first_responded_on(lead), IN_TIME)
		self.assertEqual(sla_status(lead), "Fulfilled")

	def test_late_call_is_recorded_but_lead_stays_failed(self):
		lead = failed_lead(self.lead_sla)
		make_past_call(lead, start_time=LATE)

		credit_past_call_responses()

		self.assertEqual(first_responded_on(lead), LATE)
		self.assertEqual(frappe.db.get_value("CRM Lead", lead.name, "first_response_time"), 7200)
		self.assertEqual(sla_status(lead), "Failed")

	def test_calls_that_do_not_qualify_are_ignored(self):
		cases = {
			"no recording": {"recording_url": None},
			"below threshold": {"duration": 29},
			"manual": {"telephony_medium": "Manual"},
			"incoming": {"type": "Incoming"},
			"not completed": {"status": "No Answer"},
			"wrong number": {"to": AGENT_NUMBER},
			"before sla creation": {"start_time": BEFORE_SLA},
		}
		for case, overrides in cases.items():
			lead = failed_lead(self.lead_sla)
			make_past_call(lead, **{"start_time": IN_TIME, **overrides})

			credit_past_call_responses()

			self.assertIsNone(first_responded_on(lead), case)
			self.assertEqual(sla_status(lead), "Failed", case)

	def test_records_that_are_not_failed_are_ignored(self):
		for status in ("Fulfilled", "First Response Due"):
			lead = make_lead(self.lead_sla, LEAD_NUMBER)
			frappe.db.set_value("CRM Lead", lead.name, "sla_status", status, update_modified=False)
			make_past_call(lead, start_time=IN_TIME)

			credit_past_call_responses()

			self.assertIsNone(first_responded_on(lead), status)
			self.assertEqual(sla_status(lead), status)

	def test_earliest_call_wins(self):
		lead = failed_lead(self.lead_sla)
		make_past_call(lead, start_time=LATE)
		make_past_call(lead, start_time=IN_TIME)
		make_past_call(lead, start_time=datetime(2024, 1, 1, 10, 45, 0))

		credit_past_call_responses()

		self.assertEqual(first_responded_on(lead), IN_TIME)

	def test_start_falls_back_to_creation(self):
		lead = failed_lead(self.lead_sla)
		call = make_past_call(lead, start_time=None)
		frappe.db.set_value("CRM Call Log", call.name, "creation", IN_TIME, update_modified=False)

		credit_past_call_responses()

		self.assertEqual(first_responded_on(lead), IN_TIME)

	def test_lead_set_as_reference_is_credited(self):
		lead = failed_lead(self.lead_sla)
		make_past_call(None, start_time=IN_TIME, reference_doctype="CRM Lead", reference_docname=lead.name)

		credit_past_call_responses()

		self.assertEqual(first_responded_on(lead), IN_TIME)

	def test_deal_linked_through_links_is_credited_by_contact_number(self):
		deal = make_deal(self.deal_sla, contact=make_contact("+91 99887 76655").name)
		mark_failed(deal)
		make_past_call(deal, start_time=IN_TIME, to="9988776655")

		credit_past_call_responses()

		self.assertEqual(first_responded_on(deal), IN_TIME)
		self.assertEqual(sla_status(deal), "Fulfilled")

	def test_modified_is_unchanged(self):
		lead = failed_lead(self.lead_sla)
		make_past_call(lead, start_time=IN_TIME)
		modified = frappe.db.get_value("CRM Lead", lead.name, "modified")

		credit_past_call_responses()

		self.assertEqual(frappe.db.get_value("CRM Lead", lead.name, "modified"), modified)

	def test_returns_counts(self):
		for doctype in ("CRM Lead", "CRM Deal"):
			# The site's own Failed records would change the counts; the rollback restores them.
			frappe.db.set_value(
				doctype, {"sla_status": "Failed"}, "sla_status", "Fulfilled", update_modified=False
			)
		fulfilled = failed_lead(self.lead_sla)
		make_past_call(fulfilled, start_time=IN_TIME)
		late = failed_lead(self.lead_sla)
		make_past_call(late, start_time=LATE)
		failed_lead(self.lead_sla)

		checked, credited, turned_fulfilled = credit_past_call_responses()

		self.assertEqual((checked, credited, turned_fulfilled), (3, 2, 1))


def failed_lead(sla):
	return mark_failed(make_lead(sla, LEAD_NUMBER))


def mark_failed(doc):
	frappe.db.set_value(doc.doctype, doc.name, "sla_status", "Failed", update_modified=False)
	return doc


def make_past_call(record, **overrides):
	fields = {
		"doctype": "CRM Call Log",
		"type": "Outgoing",
		"status": "Completed",
		"from": AGENT_NUMBER,
		"to": LEAD_NUMBER,
		"telephony_medium": "Twilio",
		"recording_url": "https://api.twilio.com/recording.mp3",
		"duration": 45,
		"links": [{"link_doctype": record.doctype, "link_name": record.name}] if record else [],
		**overrides,
	}
	return frappe.get_doc(fields).insert(ignore_permissions=True)


def sla_status(doc):
	return frappe.db.get_value(doc.doctype, doc.name, "sla_status")
