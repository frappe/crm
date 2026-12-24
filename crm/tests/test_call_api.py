import frappe
from frappe.tests import IntegrationTestCase

from crm.api import call
from crm.tests.test_record_api import AgentApiRules

USER_NUMBER = "+91 22 4000 0001"


class TestCallApiRules(AgentApiRules, IntegrationTestCase):
	api_module = call
	methods = frozenset({"log_call"})


class TestLogCall(IntegrationTestCase):
	def setUp(self):
		frappe.db.set_value("User", "Administrator", {"mobile_no": USER_NUMBER, "phone": None})
		self.lead = frappe.get_doc(
			{"doctype": "CRM Lead", "first_name": "Call", "last_name": "Api", "mobile_no": "+91 98200 11111"}
		).insert()

	def test_outgoing_call_saves_both_numbers_and_the_note(self):
		result = call.log_call("CRM Lead", self.lead.name, "Outgoing", 12, note="Discussed pricing.")

		self.assertEqual(set(result), {"call_log", "note", "from", "to"})
		log = frappe.get_doc("CRM Call Log", result["call_log"])
		self.assertEqual(
			(log.get("from"), log.to, log.caller), (USER_NUMBER, "+91 98200 11111", "Administrator")
		)
		self.assertEqual((log.type, log.status, log.duration), ("Outgoing", "Completed", 720))
		self.assertEqual(log.note, result["note"])
		self.assertIn("Discussed pricing.", frappe.db.get_value("FCRM Note", log.note, "content"))

	def test_incoming_call_swaps_the_numbers(self):
		result = call.log_call("CRM Lead", self.lead.name, "Incoming", 3)
		self.assertEqual(
			(result["from"], result["to"], result["note"]), ("+91 98200 11111", USER_NUMBER, None)
		)
		self.assertEqual(frappe.db.get_value("CRM Call Log", result["call_log"], "receiver"), "Administrator")

	def test_refuses_a_record_with_no_number(self):
		frappe.db.set_value("CRM Lead", self.lead.name, "mobile_no", None)
		with self.assertRaisesRegex(frappe.ValidationError, "customer_number"):
			call.log_call("CRM Lead", self.lead.name, "Outgoing", 5)
		result = call.log_call("CRM Lead", self.lead.name, "Outgoing", 5, customer_number="+91 98200 22222")
		self.assertEqual(result["to"], "+91 98200 22222")

	def test_refuses_a_user_with_no_number(self):
		frappe.db.set_value("User", "Administrator", "mobile_no", None)
		with self.assertRaisesRegex(frappe.ValidationError, "no phone number"):
			call.log_call("CRM Lead", self.lead.name, "Outgoing", 5)
