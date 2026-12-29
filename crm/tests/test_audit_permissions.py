# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

"""A Sales User cannot act on records of another user. Each rule has a control that must always pass."""

import calendar
from unittest.mock import MagicMock, patch

import frappe

from crm.fcrm.doctype.crm_call_log.crm_call_log import create_lead_from_call_log
from crm.integrations.api import _is_provider_recording, get_recording_url
from crm.tests import CRMTestCase

OWNER = "audit-owner@example.com"
OTHER = "audit-other@example.com"
MANAGER = "audit-manager@example.com"


class TestAuditPermissions(CRMTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		for email, role in ((OWNER, "Sales User"), (OTHER, "Sales User"), (MANAGER, "Sales Manager")):
			if not frappe.db.exists("User", email):
				frappe.get_doc(
					doctype="User", email=email, first_name=email.split("@")[0], send_welcome_email=0
				).insert(ignore_permissions=True)
			frappe.get_doc("User", email).add_roles(role)

	def setUp(self):
		frappe.set_user("Administrator")
		frappe.db.savepoint("audit_test")
		# an assignment email is sent at once in tests, and sending it commits
		self.enterContext(patch("frappe.sendmail"))
		self.lead = frappe.get_doc(doctype="CRM Lead", first_name="Audit", lead_owner=OWNER).insert()

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback(save_point="audit_test")

	# Telephony settings

	def make_agent(self):
		return frappe.get_doc(doctype="CRM Telephony Agent", user=OWNER, mobile_no="+15550000001").insert()

	def test_control_user_changes_own_telephony_agent(self):
		agent = self.make_agent()
		with self.set_user(OWNER):
			doc = frappe.get_doc("CRM Telephony Agent", agent.name)
			doc.mobile_no = "+15550000002"
			doc.save()
		self.assertEqual(frappe.db.get_value("CRM Telephony Agent", agent.name, "mobile_no"), "+15550000002")

	def test_user_cannot_change_telephony_agent_of_another_user(self):
		agent = self.make_agent()
		with self.set_user(OTHER), self.assertRaises(frappe.PermissionError):
			doc = frappe.get_doc("CRM Telephony Agent", agent.name)
			doc.mobile_no = "+15550000003"
			doc.save()

	def test_user_cannot_delete_telephony_agent_of_another_user(self):
		agent = self.make_agent()
		with self.set_user(OTHER), self.assertRaises(frappe.PermissionError):
			frappe.delete_doc("CRM Telephony Agent", agent.name)

	def test_user_adds_only_their_own_telephony_agent(self):
		with self.set_user(OTHER):
			frappe.get_doc(doctype="CRM Telephony Agent", user=OTHER, mobile_no="+15550000006").insert()
			with self.assertRaises(frappe.PermissionError):
				self.make_agent()

	def test_user_cannot_take_over_a_telephony_agent(self):
		agent = self.make_agent()
		with self.set_user(OTHER), self.assertRaises(frappe.PermissionError):
			doc = frappe.get_doc("CRM Telephony Agent", agent.name)
			doc.user = OTHER
			doc.save()

	def test_user_cannot_rename_their_telephony_agent_to_another_user(self):
		with self.set_user(OTHER):
			agent = frappe.get_doc(
				doctype="CRM Telephony Agent", user=OTHER, mobile_no="+15550000006"
			).insert()
			with self.assertRaises(frappe.PermissionError):
				frappe.rename_doc("CRM Telephony Agent", agent.name, OWNER)

	def test_control_user_corrects_the_name_of_their_telephony_agent(self):
		agent = self.make_agent()
		old_name = f"old-{OWNER}"
		frappe.db.set_value("CRM Telephony Agent", agent.name, "name", old_name)
		with self.set_user(OWNER):
			frappe.rename_doc("CRM Telephony Agent", old_name, OWNER)
		self.assertEqual(frappe.db.get_value("CRM Telephony Agent", OWNER, "user"), OWNER)

	def test_control_manager_renames_a_telephony_agent(self):
		agent = self.make_agent()
		with self.set_user(MANAGER):
			frappe.rename_doc("CRM Telephony Agent", agent.name, OTHER)
		self.assertEqual(frappe.db.get_value("CRM Telephony Agent", OTHER, "user"), OTHER)

	def test_control_user_deletes_own_telephony_agent(self):
		agent = self.make_agent()
		with self.set_user(OWNER):
			frappe.delete_doc("CRM Telephony Agent", agent.name)
		self.assertFalse(frappe.db.exists("CRM Telephony Agent", agent.name))

	def test_control_manager_changes_the_telephony_agent_of_another_user(self):
		agent = self.make_agent()
		with self.set_user(MANAGER):
			names = frappe.get_list("CRM Telephony Agent", filters={"name": agent.name}, pluck="name")
			self.assertEqual(names, [agent.name])
			doc = frappe.get_doc("CRM Telephony Agent", agent.name)
			doc.mobile_no = "+15550000007"
			doc.save()
			frappe.delete_doc("CRM Telephony Agent", agent.name)

	def test_user_lists_only_their_own_telephony_agent(self):
		agent = self.make_agent()
		for user, expected in ((OWNER, [agent.name]), (OTHER, [])):
			with self.set_user(user):
				names = frappe.get_list("CRM Telephony Agent", filters={"name": agent.name}, pluck="name")
				self.assertEqual(names, expected)

	# Call logs

	def log_call(self, user):
		return frappe.get_doc(
			doctype="CRM Call Log",
			id=frappe.generate_hash(length=12),
			type="Outgoing",
			status="Completed",
			telephony_medium="Manual",
			caller=user,
			to="+15550000004",
			**{"from": "+15550000005"},
			start_time="2026-01-01 10:00:00",
			end_time="2026-01-01 10:05:00",
			reference_doctype="CRM Lead",
			reference_docname=self.lead.name,
		).insert()

	def test_control_owner_logs_call_on_own_lead(self):
		with self.set_user(OWNER):
			self.log_call(OWNER)
		self.assertTrue(frappe.db.exists("CRM Call Log", {"reference_docname": self.lead.name}))

	def test_call_log_does_not_change_a_lead_the_user_cannot_open(self):
		with self.set_user(OTHER):
			self.assertFalse(frappe.has_permission("CRM Lead", "read", self.lead.name))
			self.assertRaises(frappe.PermissionError, self.log_call, OTHER)
		self.assertFalse(frappe.db.exists("CRM Call Log", {"reference_docname": self.lead.name}))

	def make_call(self, user, ignore_permissions=False, **values):
		return frappe.get_doc(
			doctype="CRM Call Log",
			type="Incoming",
			status="Completed",
			receiver=user,
			to="+15550000005",
			**{"from": "+15550000004"},
			**values,
		).insert(ignore_permissions=ignore_permissions)

	def test_every_linked_lead_is_checked(self):
		own = frappe.get_doc(doctype="CRM Lead", first_name="Own", lead_owner=OTHER).insert()
		links = [
			{"link_doctype": "CRM Lead", "link_name": own.name},
			{"link_doctype": "CRM Lead", "link_name": self.lead.name},
		]
		with self.set_user(OTHER):
			self.make_call(OTHER, links=links[:1])
			with self.assertRaises(frappe.PermissionError):
				self.make_call(OTHER, links=links)

	def test_a_linked_deal_is_checked(self):
		deal = frappe.get_doc(doctype="CRM Deal", deal_owner=OWNER).insert()
		reference = {"reference_doctype": "CRM Deal", "reference_docname": deal.name}
		with self.set_user(OWNER):
			self.make_call(OWNER, **reference)
		with self.set_user(OTHER), self.assertRaises(frappe.PermissionError):
			self.make_call(OTHER, **reference)

	def test_a_saved_call_cannot_move_to_a_lead_the_user_cannot_open(self):
		with self.set_user(OTHER):
			call = self.make_call(OTHER)
			call.reference_doctype, call.reference_docname = "CRM Lead", self.lead.name
			self.assertRaises(frappe.PermissionError, call.save)

	def test_control_integration_links_any_lead_and_the_user_still_edits_the_call(self):
		with self.set_user(OTHER):
			call = self.make_call(
				OTHER,
				ignore_permissions=True,
				reference_doctype="CRM Lead",
				reference_docname=self.lead.name,
			)
			call = frappe.get_doc("CRM Call Log", call.name)
			call.duration = 5
			call.save()

	def test_control_lead_from_a_call_can_go_to_another_owner(self):
		with self.set_user(OTHER):
			call = self.make_call(OTHER)
			lead = create_lead_from_call_log(
				{"name": call.name}, {"first_name": "Routed", "lead_owner": OWNER}
			)
		call.reload()
		self.assertEqual([link.link_name for link in call.links], [lead])

	# Recording credentials

	def credentials_sent_for(self, url):
		"""The credentials the recording player attaches; the provider itself is never called."""
		with self.set_user(OTHER):
			log = frappe.get_doc(
				doctype="CRM Call Log",
				id=frappe.generate_hash(length=12),
				type="Outgoing",
				status="Completed",
				telephony_medium="Twilio",
				caller=OTHER,
				to="+15550000004",
				recording_url=url,
				**{"from": "+15550000005"},
			).insert()
			upstream = MagicMock(status_code=200, headers={"Content-Type": "audio/mpeg"})
			with (
				patch("crm.integrations.api._get_recording_credentials", return_value=("key", "secret")),
				patch("crm.integrations.api._fetch_recording", return_value=upstream) as fetch,
				patch("crm.integrations.api.frappe.get_request_header", return_value=None),
			):
				get_recording_url(log.name).close()
		fetch.assert_called_once()
		return fetch.call_args.args[1]

	def test_control_recording_url_gets_credentials(self):
		url = "https://api.twilio.com/2010-04-01/Accounts/ACtest/Recordings/REtest"
		self.assertEqual(self.credentials_sent_for(url), ("key", "secret"))

	def test_other_provider_url_gets_no_credentials(self):
		url = "https://api.twilio.com/2010-04-01/Accounts/ACtest/Messages.json"
		self.assertIsNone(self.credentials_sent_for(url))

	def test_only_recording_addresses_get_credentials(self):
		twilio = "https://api.twilio.com/2010-04-01/Accounts/AC1"
		exotel = "https://recordings.exotel.com/exotelrecordings/acme/abc.mp3"
		allowed = [
			("Twilio", f"{twilio}/Recordings/RE1.mp3"),
			("Twilio", "https://api.dublin.ie1.twilio.com/2010-04-01/Accounts/AC1/Recordings/RE1"),
			("Exotel", exotel),
		]
		refused = [
			("Twilio", f"{twilio}/Recordings.json"),
			("Twilio", f"{twilio}/Recordings/RE1.json"),
			("Twilio", f"{twilio}/Recordings/RE1/../../Messages.json"),
			("Twilio", f"{twilio}/Recordings/RE1/%2e%2e/%2e%2e/Messages.json"),
			("Twilio", f"{twilio}/Messages.json?x=/Recordings/RE1"),
			("Twilio", f"{twilio}/Recordings/RE1\n"),
			("Twilio", "https://api.twilio.com@example.com/2010-04-01/Accounts/AC1/Recordings/RE1"),
			("Twilio", exotel),
			("Exotel", "https://api.exotel.com/v1/Accounts/acme/Calls.json"),
			("Exotel", "https://recordings.exotel.com/a/../b.mp3"),
			("Manual", exotel),
		]
		for medium, url in allowed:
			self.assertTrue(_is_provider_recording(medium, url), url)
		for medium, url in refused:
			self.assertFalse(_is_provider_recording(medium, url), url)
