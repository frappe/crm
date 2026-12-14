import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import add_to_date, get_datetime, now_datetime

from crm.api import record
from crm.api.record.additional_activities import get_sla_rows
from crm.fcrm.doctype.crm_service_level_agreement.test_crm_service_level_agreement import (
	create_test_sla_with_priorities,
)

# no role at all: reads only the records shared with them
SHARED_ONLY_USER = "timeline.shared@example.com"


class TestSlaTimelineRows(IntegrationTestCase):
	"""CRM Lead and CRM Deal show SLA events as "sla" rows built from their SLA fields."""

	def test_a_started_sla_shows_when_the_first_response_is_due(self):
		start = add_to_date(now_datetime(), hours=-1)
		due = add_to_date(now_datetime(), hours=1)

		rows = sla_rows(sla_creation=start, response_by=due)

		self.assertEqual(list(rows), ["started"])
		self.assertEqual(rows["started"]["timestamp"], str(start))
		self.assertIsNone(rows["started"]["author"])
		self.assertEqual(rows["started"]["data"]["due"], str(due))
		self.assertIn("first response due by", rows["started"]["data"]["text"])
		# to the minute, no seconds
		self.assertTrue(rows["started"]["data"]["text"].endswith(due.strftime("%H:%M")))
		self.assertIsNone(rows["started"]["data"]["responded_on"])

	def test_a_first_response_within_the_sla(self):
		start = add_to_date(now_datetime(), hours=-3)

		rows = sla_rows(
			sla_creation=start,
			response_by=add_to_date(start, hours=2),
			first_responded_on=add_to_date(start, hours=1),
			first_response_time=3600,
		)

		response = rows["first_response"]["data"]
		self.assertEqual(response["text"], "First response after 1h, within the SLA")
		self.assertEqual(rows["started"]["data"]["responded_on"], response["responded_on"])
		self.assertIsNone(response["late_by"])
		self.assertNotIn("overdue", rows)

	def test_a_late_first_response_says_by_how_much(self):
		start = add_to_date(now_datetime(), hours=-5)

		rows = sla_rows(
			sla_creation=start,
			response_by=add_to_date(start, hours=1),
			first_responded_on=add_to_date(start, hours=3),
			first_response_time=3 * 3600,
		)

		self.assertEqual(rows["first_response"]["data"]["late_by"], 2 * 3600)
		self.assertTrue(rows["first_response"]["data"]["late"])
		self.assertEqual(rows["first_response"]["data"]["text"], "First response after 3h, late by 2h")
		self.assertNotIn("overdue", rows)

	def test_a_passed_deadline_with_no_response_shows_at_the_deadline(self):
		due = add_to_date(now_datetime(), hours=-1)

		rows = sla_rows(sla_creation=add_to_date(due, hours=-1), response_by=due, sla_status="Failed")

		self.assertEqual(rows["overdue"]["timestamp"], str(due))
		self.assertEqual(rows["overdue"]["data"]["text"], "First response deadline passed")
		self.assertGreaterEqual(rows["overdue"]["data"]["late_by"], 3600)

	def test_no_rows_without_an_sla(self):
		self.assertEqual(sla_rows(sla=None, sla_creation=now_datetime()), {})

	def test_rolling_responses_after_the_first_show_one_row_each(self):
		sla = create_test_sla_with_priorities(rolling_responses=True, sla_name=frappe.generate_hash(length=8))
		start = add_to_date(now_datetime(), days=-3)
		lead = new_lead(
			sla=sla.name,
			sla_creation=start,
			response_by=add_to_date(start, hours=2),
			first_responded_on=add_to_date(start, hours=1),
			last_responded_on=add_to_date(start, hours=1),
			first_response_time=3600,
			last_response_time=3600,
			communication_status="High",
		)
		sla.set_rolling_responses(lead)  # the first response
		sla.set_rolling_responses(lead)  # a later reply, now: past the deadline

		rows = {row["key"]: row for row in get_sla_rows(lead)}

		self.assertEqual(len(lead.rolling_responses), 2)
		self.assertEqual(set(rows), {"sla:started", "sla:first_response", "sla:response:2"})
		self.assertEqual(rows["sla:response:2"]["data"]["text"], "Replied after the deadline")
		self.assertTrue(rows["sla:response:2"]["data"]["late"])
		self.assertFalse(rows["sla:first_response"]["data"]["late"])

	def test_a_rolling_sla_reads_the_first_responses_outcome_from_its_first_row(self):
		start = add_to_date(now_datetime(), hours=-6)
		first = add_to_date(start, hours=3)
		fields = {
			"sla_creation": start,
			"first_responded_on": first,
			"first_response_time": 3 * 3600,
			# the latest rolling deadline, not the first response's
			"response_by": add_to_date(now_datetime(), hours=1),
			"rolling_responses": [{"responded_on": first, "status": "Failed"}],
		}

		rows = sla_rows(**fields)

		self.assertEqual(rows["started"]["data"]["text"], "Timeline SLA started")
		self.assertIsNone(rows["started"]["data"]["due"])
		self.assertEqual(rows["first_response"]["data"]["text"], "First response after 3h, past the deadline")
		self.assertTrue(rows["first_response"]["data"]["late"])
		self.assertIsNone(rows["first_response"]["data"]["late_by"])

	def test_a_passed_rolling_deadline_shows_when_the_customer_waits(self):
		last_response = add_to_date(now_datetime(), hours=-5)
		due = add_to_date(now_datetime(), hours=-1)
		fields = {
			"sla_creation": add_to_date(last_response, hours=-1),
			"first_responded_on": last_response,
			"last_responded_on": last_response,
			"response_by": due,
			"rolling_responses": [{"responded_on": last_response, "status": "Fulfilled"}],
		}

		waiting = sla_rows(sla_status="Rolling Response Due", **fields)
		answered = sla_rows(sla_status="Fulfilled", **fields)

		self.assertEqual(waiting["overdue"]["data"]["text"], "Response deadline passed")
		self.assertEqual(waiting["overdue"]["timestamp"], str(due))
		self.assertNotIn("overdue", answered)

	def test_an_open_rolling_deadline_shows_when_the_reply_is_due(self):
		last_response = add_to_date(now_datetime(), hours=-3)
		fields = {
			"sla_creation": add_to_date(last_response, hours=-1),
			"first_responded_on": last_response,
			"last_responded_on": last_response,
			"rolling_responses": [{"responded_on": last_response, "status": "Fulfilled"}],
		}
		due = add_to_date(now_datetime(), hours=1)
		passed = add_to_date(now_datetime(), hours=-1)

		waiting = sla_rows(sla_status="Rolling Response Due", response_by=due, **fields)
		answered = sla_rows(sla_status="Fulfilled", response_by=due, **fields)
		missed = sla_rows(sla_status="Rolling Response Due", response_by=passed, **fields)

		reply_due = waiting["reply_due"]
		self.assertEqual(reply_due["timestamp"], str(due))
		self.assertEqual(reply_due["data"]["due"], str(due))
		self.assertFalse(reply_due["data"]["late"])
		self.assertTrue(reply_due["data"]["text"].startswith("Customer waiting for a reply, due by "))
		self.assertNotIn("overdue", waiting)
		self.assertNotIn("reply_due", answered)
		# once the deadline passes, the overdue row takes its place
		self.assertNotIn("reply_due", missed)
		self.assertEqual(missed["overdue"]["data"]["text"], "Response deadline passed")

	def test_get_activities_shows_sla_rows_on_a_lead(self):
		lead = set_sla_fields(new_lead().insert(), sla_creation=add_to_date(now_datetime(), hours=-1))

		rows = record.get_activities("CRM Lead", lead.name)["activities"]

		self.assertIn("sla:started", {row["key"] for row in rows})

	def test_a_user_who_cannot_read_the_sla_fields_sees_no_sla_rows(self):
		lead = set_sla_fields(new_lead().insert(), sla_creation=add_to_date(now_datetime(), hours=-1))
		create_shared_only_user()
		frappe.share.add_docshare(
			"CRM Lead", lead.name, SHARED_ONLY_USER, flags={"ignore_share_permission": True}
		)

		with self.set_user(SHARED_ONLY_USER):
			self.assertFalse(lead.has_permlevel_access_to("sla_status"))
			rows = record.get_activities("CRM Lead", lead.name)["activities"]

		self.assertIn("creation", {row["key"] for row in rows})
		self.assertNotIn("sla", {row["type"] for row in rows})

	def test_a_deal_shows_the_sla_it_copied_from_its_lead_once_as_the_leads(self):
		start = add_to_date(now_datetime(), hours=-3)
		sla_fields = {
			"sla_creation": start,
			"response_by": add_to_date(start, hours=2),
			"first_responded_on": add_to_date(start, hours=1),
			"first_response_time": 3600,
		}
		lead = set_sla_fields(new_lead().insert(), **sla_fields)
		deal = set_sla_fields(frappe.get_doc(doctype="CRM Deal", lead=lead.name).insert(), **sla_fields)

		rows = record.get_activities("CRM Deal", deal.name)["activities"]

		sla_keys = {row["key"] for row in rows if row["type"] == "sla"}
		prefix = f"CRM Lead:{lead.name}:"
		self.assertEqual(sla_keys, {f"{prefix}sla:started", f"{prefix}sla:first_response"})


def new_lead(**fields):
	return frappe.get_doc(
		doctype="CRM Lead", first_name="SLA", last_name=frappe.generate_hash(length=6), **fields
	)


def set_sla_fields(doc, **fields):
	"""Set SLA fields as the SLA would; a record with no SLA clears some of them on save."""
	frappe.db.set_value(doc.doctype, doc.name, {"sla": "Timeline SLA", **fields})
	doc.reload()
	return doc


def sla_rows(**fields) -> dict[str, dict]:
	return {row["data"]["event"]: row for row in get_sla_rows(new_lead(**{"sla": "Timeline SLA", **fields}))}


def create_shared_only_user():
	if not frappe.db.exists("User", SHARED_ONLY_USER):
		frappe.get_doc(doctype="User", email=SHARED_ONLY_USER, first_name="Shared").insert(
			ignore_permissions=True
		)
