# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

from datetime import datetime

import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import get_datetime

from crm.fcrm.doctype.crm_service_level_agreement.test_crm_service_level_agreement import (
	create_test_sla_with_priorities,
)
from crm.fcrm.doctype.crm_service_level_agreement.test_record_response import RESPONSE_BY, SLA_CREATION
from crm.integrations.sla import VerifiedCall, record_call_response

ANSWERED_AT = datetime(2024, 1, 1, 10, 30, 0)
LEAD_NUMBER = "+91 98765 43210"
AGENT_NUMBER = "+91 91234 56789"


class TestSLACallResponse(IntegrationTestCase):
	def setUp(self):
		frappe.db.set_single_value("System Settings", "country", "India")
		frappe.db.set_single_value("FCRM Settings", "sla_min_call_seconds", 30)
		frappe.db.set_single_value("FCRM Settings", "auto_mark_replied_on_response", 1)
		self.lead_sla = create_test_sla_with_priorities(sla_name="Call Lead SLA")
		self.deal_sla = create_test_sla_with_priorities(sla_name="Call Deal SLA", apply_on="CRM Deal")

	def tearDown(self):
		frappe.db.rollback()

	def test_lead_is_credited(self):
		lead = make_lead(self.lead_sla, LEAD_NUMBER)
		call = make_call(links=[lead])

		self.assertEqual(record_call_response(call), [lead.name])
		self.assertEqual(first_responded_on(lead), ANSWERED_AT)

	def test_verified_call_marks_replied(self):
		lead = make_lead(self.lead_sla, LEAD_NUMBER)

		record_call_response(make_call(links=[lead]))

		saved = frappe.db.get_value(
			"CRM Lead", lead.name, ["communication_status", "sla_status"], as_dict=True
		)
		self.assertEqual(saved.communication_status, "Replied")
		self.assertEqual(saved.sla_status, "Fulfilled")
		source = frappe.db.get_value(
			"CRM Lead",
			lead.name,
			["communication_status_source", "communication_status_set_by", "communication_status_set_on"],
			as_dict=True,
		)
		self.assertEqual(source.communication_status_source, "Call")
		self.assertEqual(source.communication_status_set_by, "Administrator")
		self.assertEqual(get_datetime(source.communication_status_set_on), ANSWERED_AT)

	def test_call_before_the_customer_wrote_again_keeps_status(self):
		lead = make_lead(self.lead_sla, LEAD_NUMBER)
		frappe.db.set_value("CRM Lead", lead.name, "last_inbound_at", datetime(2024, 1, 1, 10, 45, 0))

		record_call_response(make_call(links=[lead]))

		self.assertEqual(frappe.db.get_value("CRM Lead", lead.name, "communication_status"), "Medium")

	def test_deal_is_credited_through_its_contact_number(self):
		contact = make_contact("+91 99887 76655")
		deal = make_deal(self.deal_sla, contact=contact.name)
		call = make_call(links=[deal], to="9988776655")

		self.assertEqual(record_call_response(call), [deal.name])
		self.assertEqual(first_responded_on(deal), ANSWERED_AT)

	def test_number_matches_in_any_format(self):
		for stored in ("+91 98765 43210", "09876543210", "9876543210"):
			for dialled in ("+919876543210", "09876543210", "9876543210", "+91-98765-43210"):
				lead = make_lead(self.lead_sla, stored)
				call = make_call(links=[lead], to=dialled)
				self.assertEqual(record_call_response(call), [lead.name], (stored, dialled))

	def test_not_credited_when_rules_fail(self):
		cases = {
			"incoming": {"outgoing": False},
			"not completed": {"completed": False},
			"below threshold": {"talk_seconds": 29},
			"agent's own number": {"to": AGENT_NUMBER},
		}
		for case, overrides in cases.items():
			lead = make_lead(self.lead_sla, LEAD_NUMBER)
			call = make_call(links=[lead], **overrides)

			self.assertEqual(record_call_response(call), [], case)
			self.assertIsNone(first_responded_on(lead), case)

	def test_threshold_is_read_from_settings(self):
		frappe.db.set_single_value("FCRM Settings", "sla_min_call_seconds", 60)
		lead = make_lead(self.lead_sla, LEAD_NUMBER)

		self.assertEqual(record_call_response(make_call(links=[lead], talk_seconds=59)), [])
		self.assertEqual(record_call_response(make_call(links=[lead], talk_seconds=60)), [lead.name])

	def test_record_without_sla_is_skipped(self):
		lead = make_lead(None, LEAD_NUMBER)
		call = make_call(links=[lead])

		self.assertEqual(record_call_response(call), [])
		self.assertIsNone(first_responded_on(lead))

	def test_only_the_record_whose_number_matches_is_credited(self):
		lead = make_lead(self.lead_sla, LEAD_NUMBER)
		deal = make_deal(self.deal_sla, contact=make_contact("+91 99887 76655").name)
		call = make_call(links=[lead, deal], to="9988776655")

		self.assertEqual(record_call_response(call), [deal.name])
		self.assertIsNone(first_responded_on(lead))
		self.assertEqual(first_responded_on(deal), ANSWERED_AT)


def make_lead(sla, mobile_no):
	lead = frappe.get_doc(
		{"doctype": "CRM Lead", "first_name": "Call SLA Lead", "mobile_no": mobile_no}
	).insert()
	return with_sla(lead, sla)


def make_deal(sla, contact):
	deal = frappe.get_doc({"doctype": "CRM Deal", "organization": "Call SLA Org"})
	deal.append("contacts", {"contact": contact, "is_primary": 1})
	deal.flags.ignore_mandatory = True
	deal.flags.ignore_links = True
	deal.insert(ignore_permissions=True)
	return with_sla(deal, sla)


def make_contact(mobile_no):
	contact = frappe.get_doc({"doctype": "Contact", "first_name": "Call SLA Contact"})
	contact.append("phone_nos", {"phone": mobile_no, "is_primary_mobile_no": 1})
	return contact.insert()


def with_sla(doc, sla):
	frappe.db.set_value(
		doc.doctype,
		doc.name,
		{
			"sla": sla.name if sla else None,
			"communication_status": sla.get_default_priority() if sla else None,
			"sla_creation": SLA_CREATION if sla else None,
			"response_by": RESPONSE_BY if sla else None,
			"sla_status": "First Response Due" if sla else None,
			"first_responded_on": None,
		},
		update_modified=False,
	)
	return frappe.get_doc(doc.doctype, doc.name)


def make_call(links, **overrides):
	log = frappe.get_doc(
		{
			"doctype": "CRM Call Log",
			"type": "Outgoing",
			"status": "Initiated",
			"from": AGENT_NUMBER,
			"to": LEAD_NUMBER,
			"telephony_medium": "Twilio",
			"caller": "Administrator",
			"links": [{"link_doctype": doc.doctype, "link_name": doc.name} for doc in links],
		}
	).insert(ignore_permissions=True)
	fields = {
		"call_log": log.name,
		"to": LEAD_NUMBER,
		"answered_at": ANSWERED_AT,
		"talk_seconds": 45,
		"completed": True,
		"outgoing": True,
		**overrides,
	}
	return VerifiedCall(**fields)


def first_responded_on(doc):
	value = frappe.db.get_value(doc.doctype, doc.name, "first_responded_on")
	return get_datetime(value) if value else None
