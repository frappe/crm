# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

from datetime import datetime

import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import get_datetime

from crm.fcrm.doctype.crm_service_level_agreement.test_crm_service_level_agreement import (
	create_test_sla_with_priorities,
)

# Monday, inside the SLA's 09:00-17:00 working hours
SLA_CREATION = datetime(2024, 1, 1, 10, 0, 0)
RESPONSE_BY = datetime(2024, 1, 1, 11, 0, 0)


class TestRecordResponse(IntegrationTestCase):
	def setUp(self):
		self.sla = create_test_sla_with_priorities(sla_name="Record Response SLA")
		self.lead = create_lead_with_sla(self.sla)

	def tearDown(self):
		frappe.db.rollback()

	def test_response_before_deadline_is_fulfilled(self):
		at = datetime(2024, 1, 1, 10, 30, 0)

		self.assertTrue(self.sla.record_response(self.lead, at))

		saved = get_sla_fields(self.lead)
		self.assertEqual(saved.first_responded_on, at)
		self.assertEqual(saved.last_responded_on, at)
		self.assertEqual(saved.first_response_time, 1800)
		self.assertEqual(saved.last_response_time, 1800)
		self.assertEqual(saved.sla_status, "Fulfilled")

	def test_response_after_deadline_is_failed_but_recorded(self):
		at = datetime(2024, 1, 1, 12, 0, 0)

		self.assertTrue(self.sla.record_response(self.lead, at))

		saved = get_sla_fields(self.lead)
		self.assertEqual(saved.first_responded_on, at)
		self.assertEqual(saved.first_response_time, 7200)
		self.assertEqual(saved.sla_status, "Failed")

	def test_earlier_existing_response_is_kept(self):
		earlier = datetime(2024, 1, 1, 10, 15, 0)
		self.sla.record_response(self.lead, earlier)

		self.assertFalse(self.sla.record_response(self.lead, datetime(2024, 1, 1, 10, 45, 0)))

		saved = get_sla_fields(self.lead)
		self.assertEqual(saved.first_responded_on, earlier)
		self.assertEqual(saved.first_response_time, 900)

	def test_later_existing_response_is_replaced_by_earlier_one(self):
		self.sla.record_response(self.lead, datetime(2024, 1, 1, 12, 0, 0))
		earlier = datetime(2024, 1, 1, 10, 30, 0)

		self.assertTrue(self.sla.record_response(self.lead, earlier))

		saved = get_sla_fields(self.lead)
		self.assertEqual(saved.first_responded_on, earlier)
		self.assertEqual(saved.last_responded_on, earlier)
		self.assertEqual(saved.first_response_time, 1800)
		self.assertEqual(saved.last_response_time, 1800)
		self.assertEqual(saved.sla_status, "Fulfilled")

	def test_modified_is_not_bumped(self):
		modified = frappe.db.get_value("CRM Lead", self.lead.name, "modified")

		self.sla.record_response(self.lead, datetime(2024, 1, 1, 10, 30, 0))

		self.assertEqual(frappe.db.get_value("CRM Lead", self.lead.name, "modified"), modified)


def create_lead_with_sla(sla):
	lead = frappe.get_doc(
		{
			"doctype": "CRM Lead",
			"first_name": "Record Response Lead",
			"sla": sla.name,
			"communication_status": sla.get_default_priority(),
		}
	).insert()
	frappe.db.set_value(
		"CRM Lead",
		lead.name,
		{"sla_creation": SLA_CREATION, "response_by": RESPONSE_BY, "sla_status": "First Response Due"},
		update_modified=False,
	)
	return frappe.get_doc("CRM Lead", lead.name)


def get_sla_fields(lead):
	saved = frappe.db.get_value(
		"CRM Lead",
		lead.name,
		[
			"first_responded_on",
			"last_responded_on",
			"first_response_time",
			"last_response_time",
			"sla_status",
		],
		as_dict=True,
	)
	saved.first_responded_on = get_datetime(saved.first_responded_on)
	saved.last_responded_on = get_datetime(saved.last_responded_on)
	return saved
