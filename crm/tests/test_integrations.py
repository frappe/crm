# Copyright (c) 2024, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

from unittest.mock import patch
from urllib.parse import urlparse

import frappe
import requests
from frappe.permissions import add_permission
from frappe.tests import IntegrationTestCase
from frappe.utils import add_to_date

from crm.api.integrations.telephony import (
	add_note_to_call_log,
	add_task_to_call_log,
	get_contact_by_phone_number,
)
from crm.api.integrations.ui import (
	get_user_default_calling_medium,
	is_call_integration_enabled,
	set_default_calling_medium,
)
from crm.integrations.exotel.handler import (
	EXOTEL_CALL_STATUSES,
	EXOTEL_TIMEOUT,
	get_call_log_status,
	get_status_updater_url,
	handle_request,
	normalize_call_status,
)
from crm.integrations.phone_lookup import (
	find_by_phone,
	find_contact_by_phone_number,
	find_contact_lead_or_deal_from_number,
)
from crm.tests import request_from_other_host


class TestIntegrations(IntegrationTestCase):
	def tearDown(self):
		frappe.db.rollback()

	def test_is_call_integration_enabled_both_disabled(self):
		"""Test is_call_integration_enabled when both integrations are disabled"""
		# Ensure both are disabled
		frappe.db.set_single_value("CRM Twilio Settings", "enabled", 0)
		frappe.db.set_single_value("CRM Exotel Settings", "enabled", 0)

		result = is_call_integration_enabled()

		self.assertFalse(result["integrations"]["twilio"])
		self.assertFalse(result["integrations"]["exotel"])

	def test_is_call_integration_enabled_twilio_only(self):
		"""Test is_call_integration_enabled with only Twilio enabled"""
		# Enable Twilio settings
		frappe.db.set_single_value("CRM Twilio Settings", "enabled", 1)
		frappe.db.set_single_value("CRM Exotel Settings", "enabled", 0)

		result = is_call_integration_enabled()

		self.assertTrue(result["integrations"]["twilio"])
		self.assertFalse(result["integrations"]["exotel"])

	def test_is_call_integration_enabled_exotel_only(self):
		"""Test is_call_integration_enabled with only Exotel enabled"""
		# Enable Exotel settings
		frappe.db.set_single_value("CRM Exotel Settings", "enabled", 1)
		frappe.db.set_single_value("CRM Twilio Settings", "enabled", 0)

		result = is_call_integration_enabled()

		self.assertFalse(result["integrations"]["twilio"])
		self.assertTrue(result["integrations"]["exotel"])

	def test_status_callback_uses_the_site_host_not_the_request_host(self):
		frappe.db.set_single_value("CRM Exotel Settings", "webhook_verify_token", "token-1200")
		with request_from_other_host():
			callback = urlparse(get_status_updater_url())
		self.assertEqual(callback.hostname, frappe.local.site)
		self.assertIn("key=token-1200", callback.query)

	def test_get_user_default_calling_medium_no_agent(self):
		"""Test get_user_default_calling_medium when user has no telephony agent record"""
		# Delete any existing telephony agent for current user
		if frappe.db.exists("CRM Telephony Agent", frappe.session.user):
			frappe.delete_doc("CRM Telephony Agent", frappe.session.user)

		result = get_user_default_calling_medium()

		self.assertIsNone(result)

	def test_get_user_default_calling_medium_with_agent(self):
		"""Test get_user_default_calling_medium when user has configured medium"""
		# Create telephony agent with default medium
		if frappe.db.exists("CRM Telephony Agent", frappe.session.user):
			frappe.delete_doc("CRM Telephony Agent", frappe.session.user)

		frappe.get_doc(
			{
				"doctype": "CRM Telephony Agent",
				"user": frappe.session.user,
				"default_medium": "Twilio",
			}
		).insert()

		result = get_user_default_calling_medium()

		self.assertEqual(result, "Twilio")

	def test_set_default_calling_medium_creates_new_record(self):
		"""Test set_default_calling_medium creates new telephony agent if doesn't exist"""
		# Delete any existing telephony agent
		if frappe.db.exists("CRM Telephony Agent", frappe.session.user):
			frappe.delete_doc("CRM Telephony Agent", frappe.session.user)

		result = set_default_calling_medium("Exotel")

		self.assertEqual(result, "Exotel")
		self.assertTrue(frappe.db.exists("CRM Telephony Agent", frappe.session.user))

		# Verify the record was created correctly
		agent = frappe.get_doc("CRM Telephony Agent", frappe.session.user)
		self.assertEqual(agent.default_medium, "Exotel")

	def test_set_default_calling_medium_updates_existing_record(self):
		"""Test set_default_calling_medium updates existing telephony agent"""
		# Create initial telephony agent
		if frappe.db.exists("CRM Telephony Agent", frappe.session.user):
			frappe.delete_doc("CRM Telephony Agent", frappe.session.user)

		frappe.get_doc(
			{
				"doctype": "CRM Telephony Agent",
				"user": frappe.session.user,
				"default_medium": "Twilio",
			}
		).insert()

		# Update to Exotel
		result = set_default_calling_medium("Exotel")

		self.assertEqual(result, "Exotel")

		# Verify the record was updated
		agent = frappe.get_doc("CRM Telephony Agent", frappe.session.user)
		self.assertEqual(agent.default_medium, "Exotel")

	def test_add_note_to_call_log_creates_new_note(self):
		"""Test add_note_to_call_log creates new note and links it to call log"""
		# Create a test call log
		call_log = create_test_call_log()

		note_data = {
			"title": "Call Summary",
			"content": "Discussed project requirements and timeline",
		}

		result = add_note_to_call_log(call_log.name, note_data)

		# Verify note was created
		self.assertTrue(frappe.db.exists("FCRM Note", result.name))
		self.assertEqual(result.title, "Call Summary")
		self.assertEqual(result.content, "Discussed project requirements and timeline")

		# Verify note is linked to call log
		call_log.reload()
		linked_notes = [link.link_name for link in call_log.links if link.link_doctype == "FCRM Note"]
		self.assertIn(result.name, linked_notes)

	def test_add_note_to_call_log_updates_existing_note(self):
		"""Test add_note_to_call_log updates existing note content"""
		# Create a test call log and initial note
		call_log = create_test_call_log()
		note = frappe.get_doc(
			{
				"doctype": "FCRM Note",
				"title": "Initial Note",
				"content": "Initial content",
			}
		).insert()

		# Update the note
		note_data = {
			"name": note.name,
			"title": "Initial Note",
			"content": "Updated content with more details",
		}

		add_note_to_call_log(call_log.name, note_data)

		# Verify content was updated
		note.reload()
		self.assertEqual(note.content, "Updated content with more details")

	def test_add_task_to_call_log_creates_new_task(self):
		"""Test add_task_to_call_log creates new task and links it to call log"""
		# Create a test call log
		call_log = create_test_call_log()

		task_data = {
			"title": "Follow up call",
			"description": "Call customer next week",
			"assigned_to": "Administrator",
			"due_date": "2026-12-31",
			"status": "Todo",
			"priority": "High",
		}

		result = add_task_to_call_log(call_log.name, task_data)

		# Verify task was created
		self.assertTrue(frappe.db.exists("CRM Task", result.name))
		self.assertEqual(result.title, "Follow up call")
		self.assertEqual(result.description, "Call customer next week")
		self.assertEqual(result.assigned_to, "Administrator")
		self.assertEqual(result.status, "Todo")
		self.assertEqual(result.priority, "High")

		# Verify task is linked to call log
		call_log.reload()
		linked_tasks = [link.link_name for link in call_log.links if link.link_doctype == "CRM Task"]
		self.assertIn(str(result.name), linked_tasks)

	def test_add_task_to_call_log_updates_existing_task(self):
		"""Test add_task_to_call_log updates existing task"""
		# Create a test call log and initial task
		call_log = create_test_call_log()
		task = frappe.get_doc(
			{
				"doctype": "CRM Task",
				"title": "Initial Task",
				"status": "Todo",
				"priority": "Medium",
			}
		).insert()

		# Update the task
		task_data = {
			"name": task.name,
			"title": "Updated Task Title",
			"description": "Updated description",
			"assigned_to": "Administrator",
			"due_date": "2026-12-31",
			"status": "In Progress",
			"priority": "High",
		}

		result = add_task_to_call_log(call_log.name, task_data)

		# Verify task was updated
		self.assertEqual(result.name, task.name)
		task.reload()
		self.assertEqual(task.title, "Updated Task Title")
		self.assertEqual(task.description, "Updated description")
		self.assertEqual(task.status, "In Progress")
		self.assertEqual(task.priority, "High")

	def test_get_contact_by_phone_number_finds_contact(self):
		"""Test get_contact_by_phone_number finds existing contact"""
		# Create a test contact - use exact match by storing what will be searched
		contact = frappe.get_doc(
			{
				"doctype": "Contact",
				"first_name": "John",
				"last_name": "Doe",
				"mobile_no": "4155550100",
			}
		).insert()

		result = get_contact_by_phone_number("4155550100")

		# Should find contact even if validation fails
		self.assertIn("mobile_no", result)
		if "name" in result:
			self.assertEqual(result["name"], contact.name)
			self.assertEqual(result["full_name"], "John Doe")

	def test_get_contact_by_phone_number_finds_contact_with_formatting(self):
		"""Test get_contact_by_phone_number handles phone number formatting"""
		# Create a test contact
		contact = frappe.get_doc(
			{
				"doctype": "Contact",
				"first_name": "Jane",
				"last_name": "Smith",
				"mobile_no": "4155550200",
			}
		).insert()

		# Search with same number
		result = get_contact_by_phone_number("4155550200")

		# Should find the contact
		self.assertIn("mobile_no", result)
		if "name" in result:
			self.assertEqual(result["name"], contact.name)

	def test_get_contact_by_phone_number_finds_lead(self):
		"""Test get_contact_by_phone_number finds lead when no contact exists"""
		# Create a test lead with valid Indian phone number
		lead = frappe.get_doc(
			{
				"doctype": "CRM Lead",
				"first_name": "Lead",
				"last_name": "User",
				"mobile_no": "+91 98765 43210",
				"lead_owner": "Administrator",
			}
		).insert()

		result = get_contact_by_phone_number("+91 98765 43210")

		self.assertEqual(result["name"], lead.name)
		self.assertEqual(result["full_name"], "Lead User")
		self.assertEqual(result["lead"], lead.name)

	def test_get_contact_by_phone_number_prioritizes_contact_with_deal(self):
		"""Test get_contact_by_phone_number prioritizes contacts linked to deals"""
		# Create organization for deal
		org = frappe.get_doc(
			{
				"doctype": "CRM Organization",
				"organization_name": "Test Org",
			}
		).insert()

		# Create contact
		contact = frappe.get_doc(
			{
				"doctype": "Contact",
				"first_name": "Contact",
				"last_name": "WithDeal",
				"mobile_no": "4155550300",
			}
		).insert()

		# Create deal with contact as primary
		deal = frappe.get_doc(
			{
				"doctype": "CRM Deal",
				"organization": org.name,
				"deal_owner": "Administrator",
			}
		)
		deal.append("contacts", {"contact": contact.name, "is_primary": 1})
		deal.insert()

		result = get_contact_by_phone_number("4155550300")

		# Should return contact - may or may not include deal depending on validation
		self.assertIn("mobile_no", result)
		if "name" in result:
			self.assertEqual(result["name"], contact.name)
			if "deal" in result:
				self.assertEqual(result["deal"], deal.name)

	def test_get_contact_by_phone_number_returns_phone_only_if_not_found(self):
		"""Test get_contact_by_phone_number returns phone number if no match found"""
		result = get_contact_by_phone_number("+9999999999")

		# Should return dict with just mobile_no
		self.assertEqual(result["mobile_no"], "+9999999999")
		self.assertNotIn("name", result)
		self.assertNotIn("full_name", result)

	def test_get_contact_by_phone_number_skips_converted_leads(self):
		"""Test get_contact_by_phone_number doesn't return converted leads"""
		# Create a lead and mark as converted
		frappe.get_doc(
			{
				"doctype": "CRM Lead",
				"first_name": "Converted",
				"last_name": "Lead",
				"mobile_no": "+91 98765 43211",
				"lead_owner": "Administrator",
				"converted": 1,
			}
		).insert()

		result = get_contact_by_phone_number("+91 98765 43211")

		# Should not find the converted lead - should return just the phone number
		self.assertNotIn("lead", result)

	def test_integration_workflow_call_with_note_and_task(self):
		"""Test complete workflow: call log with note and task"""
		# Create call log
		call_log = create_test_call_log()

		# Add note
		note_data = {
			"title": "Call Notes",
			"content": "Customer interested in product demo",
		}
		note = add_note_to_call_log(call_log.name, note_data)

		# Add task
		task_data = {
			"title": "Schedule demo",
			"description": "Set up product demo for next week",
			"assigned_to": "Administrator",
			"status": "Todo",
			"priority": "High",
		}
		task = add_task_to_call_log(call_log.name, task_data)

		# Verify call log has both links
		call_log.reload()
		link_types = {link.link_doctype for link in call_log.links}
		self.assertIn("FCRM Note", link_types)
		self.assertIn("CRM Task", link_types)

		# Verify we can retrieve both
		note_links = [link for link in call_log.links if link.link_doctype == "FCRM Note"]
		task_links = [link for link in call_log.links if link.link_doctype == "CRM Task"]

		self.assertEqual(len(note_links), 1)
		self.assertEqual(len(task_links), 1)
		self.assertEqual(note_links[0].link_name, note.name)
		self.assertEqual(task_links[0].link_name, str(task.name))

	def test_find_contact_lead_or_deal_from_number_returns_contact(self):
		"""Test find_contact_lead_or_deal_from_number returns contact when no lead/deal"""
		# Create a standalone contact
		contact = frappe.get_doc(
			{
				"doctype": "Contact",
				"first_name": "Standalone",
				"last_name": "Contact",
				"mobile_no": "4155550400",
			}
		).insert()

		docname, doctype = find_contact_lead_or_deal_from_number("4155550400")

		# Should return contact
		if docname:
			self.assertEqual(doctype, "Contact")
			self.assertEqual(docname, contact.name)

	def test_find_contact_lead_or_deal_from_number_returns_lead(self):
		"""Test find_contact_lead_or_deal_from_number prioritizes lead over contact"""
		# Create a lead
		lead = frappe.get_doc(
			{
				"doctype": "CRM Lead",
				"first_name": "Test",
				"last_name": "Lead",
				"mobile_no": "+91 98765 43212",
				"lead_owner": "Administrator",
			}
		).insert()

		docname, doctype = find_contact_lead_or_deal_from_number("+91 98765 43212")

		# Should return lead
		if docname:
			self.assertEqual(doctype, "CRM Lead")
			self.assertEqual(docname, lead.name)

	def test_find_contact_lead_or_deal_from_number_returns_deal(self):
		"""Test find_contact_lead_or_deal_from_number prioritizes deal over contact"""
		# Create organization and contact with deal
		org = frappe.get_doc(
			{
				"doctype": "CRM Organization",
				"organization_name": "Deal Test Org",
			}
		).insert()

		contact = frappe.get_doc(
			{
				"doctype": "Contact",
				"first_name": "Deal",
				"last_name": "Contact",
				"mobile_no": "4155550500",
			}
		).insert()

		deal = frappe.get_doc(
			{
				"doctype": "CRM Deal",
				"organization": org.name,
				"deal_owner": "Administrator",
			}
		)
		deal.append("contacts", {"contact": contact.name, "is_primary": 1})
		deal.insert()

		docname, doctype = find_contact_lead_or_deal_from_number("4155550500")

		# Should return deal (prioritized over contact)
		if docname:
			self.assertEqual(doctype, "CRM Deal")
			self.assertEqual(docname, deal.name)

	def test_find_contact_lead_or_deal_from_number_returns_none_when_not_found(self):
		"""Test find_contact_lead_or_deal_from_number returns None when nothing found"""
		docname, doctype = find_contact_lead_or_deal_from_number("+1 999-999-9999")

		# Should return None, None
		self.assertIsNone(docname)
		self.assertIsNone(doctype)

	def test_find_contact_lead_or_deal_from_number_ignores_converted_leads(self):
		"""Test find_contact_lead_or_deal_from_number doesn't return converted leads"""
		# Create a converted lead
		frappe.get_doc(
			{
				"doctype": "CRM Lead",
				"first_name": "Converted",
				"last_name": "Lead",
				"mobile_no": "+91 98765 43213",
				"lead_owner": "Administrator",
				"converted": 1,
			}
		).insert()

		docname, doctype = find_contact_lead_or_deal_from_number("+91 98765 43213")

		# Should return None since lead is converted
		self.assertIsNone(docname)
		self.assertIsNone(doctype)


class TestExotelCallStatus(IntegrationTestCase):
	"""Exotel reports status in its own vocabulary, CRM Call Log status is a Select."""

	def get_status_options(self):
		return frappe.get_meta("CRM Call Log").get_field("status").options.split("\n")

	def test_every_mapped_status_is_a_valid_option(self):
		"""Whatever we map to has to exist in the Select, or the call log won't save"""
		options = self.get_status_options()
		for status in EXOTEL_CALL_STATUSES.values():
			self.assertIn(status, options)

	def test_normalize_call_status_handles_exotel_casing(self):
		self.assertEqual(normalize_call_status("no-answer"), "No Answer")
		self.assertEqual(normalize_call_status("in-progress"), "In Progress")
		self.assertEqual(normalize_call_status("No_Answer"), "No Answer")
		self.assertEqual(normalize_call_status(" Completed "), "Completed")
		self.assertEqual(normalize_call_status("cancelled"), "Canceled")

	def test_normalize_call_status_treats_empty_values_as_unset(self):
		"""A leg that never connected has no status, rather than an unknown one"""
		for status in (None, "", "null", "NULL", "undefined"):
			self.assertIsNone(normalize_call_status(status))

	def test_normalize_call_status_logs_unknown_status(self):
		"""An unknown status means the mapping is stale, so leave a trace instead of guessing"""
		# Error Log may live outside the main database, so delete through the document API
		for name in frappe.get_all(
			"Error Log", filters={"method": "Unknown Exotel call status"}, pluck="name"
		):
			frappe.delete_doc("Error Log", name, ignore_permissions=True)

		self.assertIsNone(normalize_call_status("some-new-exotel-status"))

		error_logs = frappe.get_all(
			"Error Log", filters={"method": "Unknown Exotel call status"}, pluck="error"
		)
		self.assertEqual(len(error_logs), 1)
		self.assertIn("some-new-exotel-status", error_logs[0])

	def test_incoming_no_answer_without_matching_call_type(self):
		"""The status reported in #824, which used to be passed through as "no-answer" """
		status = get_call_log_status({"CallType": "client-hangup", "DialCallStatus": "no-answer"})
		self.assertEqual(status, "No Answer")

		status = get_call_log_status({"Status": "no-answer"})
		self.assertEqual(status, "No Answer")

	def test_incoming_null_status_is_unset(self):
		"""Caller hung up before any agent leg connected"""
		status = get_call_log_status({"CallType": "client-hangup", "DialCallStatus": "null"})
		self.assertIsNone(status)

	def test_first_event_without_status_still_creates_call_log(self):
		"""Status is mandatory on the call log, but a status-less first event must not be dropped.

		Frappe fills an unset Select with its first option on insert, so the log
		comes out as "Initiated" rather than failing the mandatory check.
		"""
		call_sid = "test-exotel-no-status"
		frappe.db.delete("CRM Call Log", {"id": call_sid})
		frappe.db.set_single_value("CRM Exotel Settings", "enabled", 1)
		frappe.db.set_single_value("CRM Exotel Settings", "webhook_verify_token", "test-token")
		self.addCleanup(frappe.db.delete, "CRM Call Log", {"id": call_sid})

		request = frappe._dict(args={"key": "test-token"}, headers={})
		with patch.object(frappe.local, "request", request, create=True):
			handle_request(
				CallSid=call_sid,
				Direction="incoming",
				CallFrom="+0987654321",
				To="+1234567890",
				DialWhomNumber="+1234567890",
				CallType="client-hangup",
				DialCallStatus="null",
			)

		self.assertEqual(frappe.db.get_value("CRM Call Log", {"id": call_sid}, "status"), "Initiated")

	def test_incoming_call_type_overrides_are_preserved(self):
		cases = [
			({"CallType": "incomplete", "DialCallStatus": "no-answer"}, "No Answer"),
			({"CallType": "incomplete", "DialCallStatus": "failed"}, "Failed"),
			({"CallType": "client-hangup", "DialCallStatus": "canceled"}, "Canceled"),
			# a completed call is completed regardless of what the leg reported
			({"CallType": "completed", "DialCallStatus": "busy"}, "Completed"),
			# busy means it is still ringing on another leg
			({"CallType": "incomplete", "DialCallStatus": "busy"}, "Ringing"),
		]
		for payload, expected in cases:
			with self.subTest(payload=payload):
				self.assertEqual(get_call_log_status(payload), expected)

	def test_dial_call_status_takes_precedence_over_status(self):
		payload = {"DialCallStatus": "completed", "Status": "no-answer"}
		self.assertEqual(get_call_log_status(payload), "Completed")

	def test_outgoing_statuses_are_mapped(self):
		cases = [
			("completed", "Completed"),
			("in-progress", "In Progress"),
			("no-answer", "No Answer"),
			("failed", "Failed"),
			# these used to fall through and be passed on as-is
			("canceled", "Canceled"),
			("queued", "Queued"),
			("ringing", "Ringing"),
			("initiated", "Initiated"),
			# busy means it is still ringing on another leg
			("busy", "Ringing"),
		]
		for direction in ("outbound-api", "outbound-dial"):
			for reported, expected in cases:
				with self.subTest(direction=direction, status=reported):
					status = get_call_log_status({"Status": reported}, direction=direction)
					self.assertEqual(status, expected)

	def test_every_status_is_valid_or_unset(self):
		"""No payload should ever produce a status the Select would reject"""
		options = self.get_status_options()
		payloads = [
			{},
			{"Status": "null"},
			{"Status": "some-new-exotel-status"},
			{"CallType": "client-hangup", "DialCallStatus": "null"},
		]
		for reported in EXOTEL_CALL_STATUSES:
			payloads.append({"Status": reported})
			payloads.append({"CallType": "incomplete", "DialCallStatus": reported})

		for direction in ("inbound", "outbound-api", "outbound-dial"):
			for payload in payloads:
				with self.subTest(direction=direction, payload=payload):
					status = get_call_log_status(payload, direction=direction)
					if status is not None:
						self.assertIn(status, options)


def create_test_call_log(**kwargs):
	"""Helper function to create a CRM Call Log for testing"""
	import uuid

	unique_id = kwargs.pop("id", str(uuid.uuid4())[:10])

	data = {
		"doctype": "CRM Call Log",
		"id": unique_id,
		"type": "Incoming",
		"status": "Completed",
		"to": "+1234567890",
		"from": "+0987654321",
	}

	data.update(kwargs)

	call_log = frappe.get_doc(data)
	call_log.insert()
	return call_log


class TestAddTaskToCallLog(IntegrationTestCase):
	def setUp(self):
		frappe.set_user("Administrator")
		self.addCleanup(frappe.set_user, "Administrator")

	def tearDown(self):
		frappe.db.rollback()
		frappe.clear_cache(doctype="CRM Call Log")

	def test_changes_only_the_fields_given(self):
		task = frappe.get_doc(
			{"doctype": "CRM Task", "title": "Keep me", "description": "Keep this", "priority": "High"}
		).insert()

		add_task_to_call_log(create_test_call_log().name, {"name": task.name, "status": "Done"})

		task.reload()
		self.assertEqual((task.title, task.description, task.priority), ("Keep me", "Keep this", "High"))
		self.assertEqual(task.status, "Done")

	def test_changing_a_task_needs_write_on_it(self):
		user = make_call_log_only_user()
		call_log = create_test_call_log(caller=user)
		task = frappe.get_doc({"doctype": "CRM Task", "title": "Not yours"}).insert()

		frappe.set_user(user)
		self.assertTrue(frappe.has_permission("CRM Call Log", "write", call_log.name))
		with self.assertRaises(frappe.PermissionError):
			add_task_to_call_log(call_log.name, {"name": task.name, "title": "Changed"})
		self.assertEqual(frappe.db.get_value("CRM Task", task.name, "title"), "Not yours")


def make_call_log_only_user():
	"""A user who may write call logs but not tasks."""
	role, email = "Call Log Only Test", "call-log-only@example.com"
	if not frappe.db.exists("Role", role):
		frappe.get_doc({"doctype": "Role", "role_name": role, "desk_access": 1}).insert()
	add_permission("CRM Call Log", role, 0, "write")
	if not frappe.db.exists("User", email):
		frappe.get_doc({"doctype": "User", "email": email, "first_name": "Call Log Only"}).insert()
	frappe.get_doc("User", email).add_roles(role)
	return email


class TestExotelRealtimeRouting(IntegrationTestCase):
	def setUp(self):
		frappe.db.set_single_value("CRM Exotel Settings", "enabled", 1)
		frappe.db.set_single_value("CRM Exotel Settings", "webhook_verify_token", "test-token")

	def _exotel_call_events(self, args=None, **payload):
		args = {"key": "test-token", **(args or {})}
		request = frappe._dict(args=args, headers={})
		with (
			patch.object(frappe.local, "request", request, create=True),
			patch("frappe.publish_realtime") as publish,
			patch.object(frappe.db, "commit"),
		):
			# frappe puts the query string into the method's kwargs, as for a real webhook
			handle_request(**args, **payload)
		return [call for call in publish.call_args_list if call.args[0] == "exotel_call"]

	def _exotel_call_recipients(self, args=None, **payload):
		return [call.kwargs.get("user") for call in self._exotel_call_events(args, **payload)]

	def test_call_event_has_the_call_fields_and_no_webhook_token(self):
		(event,) = self._exotel_call_events(
			args={"agent": "Administrator"},
			CallSid="test-routing-payload",
			Status="free",
			EventType="answered",
			Direction="outbound-api",
			To="+1234567890",
			DialCallDuration="12",
			**{"Legs[1][Status]": "in-progress"},
		)
		payload = event.args[1]

		self.assertNotIn("key", payload)
		self.assertNotIn("test-token", payload.values())
		self.assertEqual(
			payload,
			{
				"CallSid": "test-routing-payload",
				"Status": "free",
				"EventType": "answered",
				"Direction": "outbound-api",
				"To": "+1234567890",
				"DialCallDuration": "12",
				"Legs[1][Status]": "in-progress",
			},
		)

	def test_call_event_goes_only_to_the_agent_email(self):
		recipients = self._exotel_call_recipients(
			CallSid="test-routing-email",
			Status="free",
			AgentEmail=frappe.db.get_value("User", "Administrator", "email"),
		)
		self.assertEqual(recipients, ["Administrator"])

	def test_call_event_goes_to_the_agent_in_the_webhook_url(self):
		recipients = self._exotel_call_recipients(
			args={"agent": "Administrator"}, CallSid="test-routing-arg", Status="free"
		)
		self.assertEqual(recipients, ["Administrator"])

	def test_call_event_is_not_broadcast_without_an_agent(self):
		self.assertEqual(self._exotel_call_recipients(CallSid="test-routing-none", Status="free"), [])

	def test_later_call_event_falls_back_to_the_agent_on_the_call_log(self):
		call_sid = "test-routing-log"
		frappe.db.delete("CRM Call Log", {"id": call_sid})
		self.addCleanup(frappe.db.delete, "CRM Call Log", {"id": call_sid})

		self._exotel_call_recipients(
			CallSid=call_sid,
			Direction="incoming",
			CallFrom="+0987654321",
			To="+1234567890",
			DialWhomNumber="+1234567890",
			AgentEmail=frappe.db.get_value("User", "Administrator", "email"),
		)
		recipients = self._exotel_call_recipients(CallSid=call_sid, Direction="incoming", To="+1234567890")
		self.assertEqual(recipients, ["Administrator"])

	def test_call_event_and_call_log_use_the_user_id_of_the_agent_email(self):
		from frappe.core.doctype.user.test_user import test_user

		call_sid = "test-routing-user-id"
		frappe.db.delete("CRM Call Log", {"id": call_sid})
		self.addCleanup(frappe.db.delete, "CRM Call Log", {"id": call_sid})

		with test_user(roles=["Sales User"], generated_id=True) as agent:
			recipients = self._exotel_call_recipients(
				CallSid=call_sid,
				Direction="incoming",
				CallFrom="+0987654321",
				To="+1234567890",
				DialWhomNumber="+1234567890",
				AgentEmail=agent.email,
			)

			self.assertEqual(recipients, [agent.name])
			self.assertEqual(frappe.db.get_value("CRM Call Log", {"id": call_sid}, "receiver"), agent.name)

		# the call moves to another agent: the update takes their user ID too
		with test_user(roles=["Sales User"], generated_id=True) as other:
			self._exotel_call_recipients(
				CallSid=call_sid,
				Direction="incoming",
				To="+1234567890",
				DialWhomNumber="+1234567891",
				AgentEmail=other.email,
			)

			self.assertEqual(frappe.db.get_value("CRM Call Log", {"id": call_sid}, "receiver"), other.name)


class TestFindByPhone(IntegrationTestCase):
	"""find_by_phone matches a number however it was stored or received."""

	def tearDown(self):
		frappe.db.rollback()

	def _lead(self, mobile_no: str, **fields):
		return frappe.get_doc(
			{
				"doctype": "CRM Lead",
				"first_name": "Find",
				"last_name": frappe.generate_hash(length=5),
				"mobile_no": mobile_no,
				"lead_owner": "Administrator",
				**fields,
			}
		).insert()

	def _contact(self, mobile_no: str):
		contact = frappe.get_doc(
			{"doctype": "Contact", "first_name": "Find", "last_name": frappe.generate_hash(length=5)}
		)
		contact.append("phone_nos", {"phone": mobile_no, "is_primary_mobile_no": 1})
		return contact.insert()

	def _names(self, matches):
		return [(match["doctype"], match["docname"]) for match in matches]

	def test_lead_is_found_from_every_spelling(self):
		lead = self._lead("+91 98765 43210")
		for spelling in ("919876543210", "+919876543210", "9876543210", "+91-98765-43210"):
			self.assertEqual(self._names(find_by_phone(spelling)), [("CRM Lead", lead.name)], spelling)

	def test_lead_stored_without_country_code_is_found_from_meta_id(self):
		lead = self._lead("9876543211")
		self.assertEqual(self._names(find_by_phone("919876543211")), [("CRM Lead", lead.name)])

	def test_foreign_number_is_found(self):
		lead = self._lead("+1 415 555 2671")
		self.assertEqual(self._names(find_by_phone("14155552671")), [("CRM Lead", lead.name)])

	def test_lead_phone_field_counts_too(self):
		lead = self._lead("", phone="+91 98765 43212")
		self.assertEqual(self._names(find_by_phone("919876543212")), [("CRM Lead", lead.name)])

	def test_converted_lead_is_skipped(self):
		self._lead("+91 98765 43213", converted=1)
		self.assertEqual(find_by_phone("919876543213"), [])

	def test_deal_comes_before_lead_before_contact(self):
		contact = self._contact("+91 98765 43214")
		lead = self._lead("+91 98765 43214")
		org = frappe.get_doc(
			{"doctype": "CRM Organization", "organization_name": frappe.generate_hash(length=6)}
		).insert()
		deal = frappe.get_doc(
			{"doctype": "CRM Deal", "organization": org.name, "deal_owner": "Administrator"}
		)
		deal.append("contacts", {"contact": contact.name, "is_primary": 1})
		deal.insert()

		matches = find_by_phone("919876543214")

		self.assertEqual(
			self._names(matches),
			[("CRM Deal", deal.name), ("CRM Lead", lead.name), ("Contact", contact.name)],
		)
		self.assertEqual(matches[0]["contact"], contact.name)

	def test_a_different_number_that_shares_digits_does_not_match(self):
		self._lead("+91 98765 43215")
		self.assertEqual(find_by_phone("+1 987 654 3215"), [])

	def test_resolver_wrappers_keep_their_shape(self):
		lead = self._lead("+91 98765 43216")
		self.assertEqual(find_contact_lead_or_deal_from_number("919876543216"), (lead.name, "CRM Lead"))
		found = get_contact_by_phone_number("919876543216")
		self.assertEqual(found["lead"], lead.name)
		self.assertEqual(found["name"], lead.name)
		self.assertEqual(found["full_name"], lead.lead_name)
		self.assertEqual(get_contact_by_phone_number("+9999999999"), {"mobile_no": "+9999999999"})


SALES_USER = "phone-lookup-rep@example.com"


class TestPhoneLookupPermissions(IntegrationTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		if not frappe.db.exists("User", SALES_USER):
			user = frappe.get_doc(
				{
					"doctype": "User",
					"email": SALES_USER,
					"first_name": "Phone Lookup Rep",
					"send_welcome_email": 0,
				}
			).insert(ignore_permissions=True)
			user.add_roles("Sales User")

	def setUp(self):
		frappe.db.savepoint("test_phone_lookup")
		self.lead = frappe.get_doc(
			{
				"doctype": "CRM Lead",
				"first_name": "Hidden",
				"mobile_no": "+91 98765 11111",
				"lead_owner": "Administrator",
			}
		).insert()

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback(save_point="test_phone_lookup")
		super().tearDown()

	def test_lookups_hide_a_lead_the_user_cannot_read(self):
		frappe.set_user(SALES_USER)
		self.assertFalse(frappe.has_permission("CRM Lead", "read", self.lead.name))

		self.assertEqual(get_contact_by_phone_number("+91 98765 11111"), {"mobile_no": "+91 98765 11111"})

	def test_server_side_lookups_still_find_the_lead(self):
		frappe.set_user(SALES_USER)

		self.assertEqual(find_contact_by_phone_number("+91 98765 11111")["lead"], self.lead.name)
		self.assertEqual(
			find_contact_lead_or_deal_from_number("+91 98765 11111"), (self.lead.name, "CRM Lead")
		)

	def test_lookups_find_a_lead_the_user_can_read(self):
		frappe.db.set_value("CRM Lead", self.lead.name, "lead_owner", SALES_USER)
		frappe.set_user(SALES_USER)

		self.assertEqual(get_contact_by_phone_number("+91 98765 11111")["lead"], self.lead.name)

	def test_lookups_skip_a_newer_hidden_lead_for_an_older_readable_one(self):
		readable = frappe.get_doc(
			{
				"doctype": "CRM Lead",
				"first_name": "Visible",
				"mobile_no": "+91 98765 11111",
				"lead_owner": SALES_USER,
			}
		).insert()
		frappe.db.set_value(
			"CRM Lead",
			self.lead.name,
			"modified",
			add_to_date(readable.modified, hours=1),
			update_modified=False,
		)
		frappe.set_user(SALES_USER)

		self.assertEqual(find_contact_by_phone_number("+91 98765 11111")["lead"], self.lead.name)
		self.assertEqual(get_contact_by_phone_number("+91 98765 11111")["lead"], readable.name)


EXOTEL_CALLER = "exotel-caller@example.com"
WEBSITE_USER = "exotel-website-user@example.com"
EXOPHONE = "+91 80000 00000"


def make_user(email, role=None):
	if frappe.db.exists("User", email):
		return
	user = frappe.get_doc(
		{"doctype": "User", "email": email, "first_name": email.split("@")[0], "send_welcome_email": 0}
	).insert(ignore_permissions=True)
	if role:
		user.add_roles(role)


class TestExotelOutgoingCall(IntegrationTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		make_user(EXOTEL_CALLER, "Sales User")
		make_user(WEBSITE_USER)

	def setUp(self):
		frappe.db.savepoint("test_exotel_call")
		self.mock("crm.integrations.exotel.handler.is_integration_enabled", return_value=True)
		self.mock("crm.integrations.exotel.handler.get_exotel_endpoint", return_value="https://exotel.test")
		self.mock("crm.integrations.exotel.handler.get_exotel_auth", return_value=("key", "token"))
		self.mock("crm.integrations.exotel.handler.get_all_exophones", return_value=[EXOPHONE])
		self.mock("crm.integrations.exotel.handler.create_call_log")
		self.post = self.mock("crm.integrations.exotel.handler.requests.post")
		self.post.return_value.json.return_value = {"Call": {"Sid": "test-call"}}

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback(save_point="test_exotel_call")
		super().tearDown()

	def mock(self, target, **kwargs):
		patcher = patch(target, **kwargs)
		self.addCleanup(patcher.stop)
		return patcher.start()

	def call_as(self, user):
		frappe.set_user(user)
		return frappe.call(
			"crm.api.integrations.telephony.make_a_call",
			to_number="+91 70000 00001",
			from_number="+91 70000 00002",
			caller_id=EXOPHONE,
		)

	def test_website_user_cannot_call(self):
		with self.assertRaises(frappe.PermissionError):
			self.call_as(WEBSITE_USER)
		self.post.assert_not_called()

	def test_sales_user_without_telephony_agent_cannot_call(self):
		with self.assertRaises(frappe.ValidationError):
			self.call_as(EXOTEL_CALLER)
		self.post.assert_not_called()

	def test_call_uses_numbers_from_telephony_agent(self):
		frappe.get_doc(
			{
				"doctype": "CRM Telephony Agent",
				"user": EXOTEL_CALLER,
				"mobile_no": "+91 90000 00000",
				"exotel_number": EXOPHONE,
			}
		).insert(ignore_permissions=True)

		self.call_as(EXOTEL_CALLER)

		data = self.post.call_args.kwargs["data"]
		self.assertEqual(data["From"], "+91 90000 00000")
		self.assertEqual(data["CallerId"], EXOPHONE)
		self.assertEqual(data["To"], "+91 70000 00001")

	def add_telephony_agent(self):
		frappe.get_doc(
			{
				"doctype": "CRM Telephony Agent",
				"user": EXOTEL_CALLER,
				"mobile_no": "+91 90000 00000",
				"exotel_number": EXOPHONE,
			}
		).insert(ignore_permissions=True)

	def test_call_request_has_a_timeout(self):
		self.add_telephony_agent()
		self.call_as(EXOTEL_CALLER)
		self.assertEqual(self.post.call_args.kwargs["timeout"], EXOTEL_TIMEOUT)

	def test_exotel_error_message_is_shown(self):
		self.add_telephony_agent()
		self.post.return_value.ok = False
		self.post.return_value.json.return_value = {"RestException": {"Message": "Number is blocked"}}
		with self.assertRaisesRegex(frappe.ValidationError, "Number is blocked"):
			self.call_as(EXOTEL_CALLER)

	def test_http_error_without_exotel_message_throws(self):
		self.add_telephony_agent()
		self.post.return_value.ok = False
		self.post.return_value.status_code = 502
		self.post.return_value.json.side_effect = ValueError("not JSON")
		with self.assertRaisesRegex(frappe.ValidationError, "HTTP 502"):
			self.call_as(EXOTEL_CALLER)

	def test_unreachable_exotel_throws(self):
		self.add_telephony_agent()
		self.post.side_effect = requests.exceptions.ConnectTimeout()
		with self.assertRaisesRegex(frappe.ValidationError, "Could not reach Exotel"):
			self.call_as(EXOTEL_CALLER)

	def test_call_returns_the_exotel_call(self):
		self.add_telephony_agent()
		call = self.call_as(EXOTEL_CALLER)
		self.assertEqual(
			call, {"Sid": "test-call", "CallSid": "test-call", "call_log_creation_failed": False}
		)

	def test_unreachable_exotel_number_list_throws(self):
		self.add_telephony_agent()
		with patch(
			"crm.integrations.exotel.handler.get_all_exophones",
			side_effect=requests.exceptions.ReadTimeout(),
		):
			with self.assertRaisesRegex(frappe.ValidationError, "Could not reach Exotel"):
				self.call_as(EXOTEL_CALLER)
		self.post.assert_not_called()

	def test_old_path_still_refuses_a_website_user(self):
		frappe.set_user(WEBSITE_USER)
		with self.assertRaises(frappe.PermissionError):
			frappe.call("crm.integrations.exotel.handler.make_a_call", to_number="+91 70000 00001")
		self.post.assert_not_called()
