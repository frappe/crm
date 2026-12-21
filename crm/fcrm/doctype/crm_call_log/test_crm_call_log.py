# Copyright (c) 2023, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

from unittest.mock import MagicMock, patch

import frappe
from frappe.tests import IntegrationTestCase

from crm.api.activity import get_call_log
from crm.fcrm.doctype.crm_call_log import crm_call_log
from crm.fcrm.doctype.crm_call_log.crm_call_log import create_lead_from_call_log, parse_call_log
from crm.integrations.recording import _get_recording_credentials
from crm.tests.test_record_api import DeprecatedPathRules


class TestCRMCallLog(IntegrationTestCase):
	def tearDown(self):
		frappe.db.rollback()

	def test_call_log_creation_incoming(self):
		"""Test creating an incoming call log"""
		call = create_test_call_log(
			type="Incoming",
			status="Completed",
			caller=None,
			receiver="Administrator",
		)

		self.assertEqual(call.type, "Incoming")
		self.assertEqual(call.status, "Completed")
		self.assertEqual(call.receiver, "Administrator")

	def test_call_log_creation_outgoing(self):
		"""Test creating an outgoing call log"""
		call = create_test_call_log(
			type="Outgoing",
			status="Completed",
			caller="Administrator",
			receiver=None,
		)

		self.assertEqual(call.type, "Outgoing")
		self.assertEqual(call.status, "Completed")
		self.assertEqual(call.caller, "Administrator")

	def test_call_log_with_duration(self):
		"""Test call log with duration field"""
		call = create_test_call_log(
			type="Incoming",
			status="Completed",
			duration=120,  # 2 minutes
		)

		self.assertEqual(call.duration, 120)

	def test_call_log_with_recording_url(self):
		"""Test call log with recording URL"""
		recording_url = "https://example.com/recording.mp3"
		call = create_test_call_log(
			type="Outgoing",
			status="Completed",
			recording_url=recording_url,
		)

		self.assertEqual(call.recording_url, recording_url)

	def test_external_recording_plays_through_proxy(self):
		call = create_test_call_log(recording_url="https://example.com/recording.wav")

		self.assertEqual(
			call.as_dict()["recording_url_path"],
			f"/api/method/crm.api.integrations.ui.get_recording_url?call_log_name={call.name}",
		)

	def test_uploaded_file_recording_plays_directly(self):
		"""A recording uploaded to the site has no host for the proxy to fetch from."""
		for path in ("/files/4308.mp3", "/private/files/4308.wav"):
			call = create_test_call_log(recording_url=path)
			self.assertEqual(call.as_dict()["recording_url_path"], path)

	def test_protocol_relative_recording_is_not_played_directly(self):
		call = create_test_call_log(recording_url="//example.com/files/recording.mp3")

		self.assertIn("get_recording_url", call.as_dict()["recording_url_path"])

	def test_has_link_method(self):
		"""Test has_link method to check if document link exists"""
		# Create a lead for linking
		lead = frappe.get_doc(
			{
				"doctype": "CRM Lead",
				"first_name": "Test Lead",
				"lead_owner": "Administrator",
			}
		).insert()

		call = create_test_call_log()

		# Initially no link should exist
		self.assertFalse(call.has_link("CRM Lead", lead.name))

		# Add link
		call.link_with_reference_doc("CRM Lead", lead.name)

		# Now link should exist
		self.assertTrue(call.has_link("CRM Lead", lead.name))

	def test_link_with_reference_doc(self):
		"""Test linking call log with reference document"""
		# Create a deal for linking
		org = frappe.get_doc(
			{
				"doctype": "CRM Organization",
				"organization_name": "Test Org for Call Log",
			}
		).insert()

		deal = frappe.get_doc(
			{
				"doctype": "CRM Deal",
				"organization": org.name,
				"deal_owner": "Administrator",
			}
		).insert()

		call = create_test_call_log()

		# Link with deal
		call.link_with_reference_doc("CRM Deal", deal.name)
		call.save()

		# Verify link was created
		self.assertTrue(call.has_link("CRM Deal", deal.name))
		self.assertEqual(len(call.links), 1)
		self.assertEqual(call.links[0].link_doctype, "CRM Deal")
		self.assertEqual(call.links[0].link_name, deal.name)

	def test_link_with_reference_doc_duplicate_prevention(self):
		"""Test that linking same document twice doesn't create duplicate links"""
		lead = frappe.get_doc(
			{
				"doctype": "CRM Lead",
				"first_name": "Test Lead",
				"lead_owner": "Administrator",
			}
		).insert()

		call = create_test_call_log()

		# Link twice
		call.link_with_reference_doc("CRM Lead", lead.name)
		call.link_with_reference_doc("CRM Lead", lead.name)
		call.save()

		# Should only have one link
		self.assertEqual(len(call.links), 1)

	def test_parse_call_log_incoming(self):
		"""Test parse_call_log function with incoming call"""
		# Create a user for testing
		if not frappe.db.exists("User", "test@example.com"):
			frappe.get_doc(
				{
					"doctype": "User",
					"email": "test@example.com",
					"first_name": "Test",
				}
			).insert()

		call_data = {
			"type": "Incoming",
			"from": "+1234567890",
			"to": "+0987654321",
			"receiver": "test@example.com",
			"duration": 120,
		}

		parsed = parse_call_log(call_data)

		# Verify parsed data with actual values
		self.assertEqual(parsed["activity_type"], "incoming_call")
		self.assertEqual(parsed["_duration"], "2m")
		# _caller and _receiver are dicts with label and image
		self.assertIsInstance(parsed["_caller"], dict)
		self.assertIn("label", parsed["_caller"])
		self.assertEqual(parsed["_caller"]["label"], "Unknown")  # Phone number resolves to Unknown
		self.assertIsInstance(parsed["_receiver"], dict)
		self.assertIn("label", parsed["_receiver"])
		self.assertEqual(parsed["from"], "+1234567890")
		self.assertEqual(parsed["to"], "+0987654321")

	def test_parse_call_log_outgoing(self):
		"""Test parse_call_log function with outgoing call"""
		call_data = {
			"type": "Outgoing",
			"from": "+1234567890",
			"to": "+0987654321",
			"caller": "Administrator",
			"duration": 180,
		}

		parsed = parse_call_log(call_data)

		# Verify parsed data with actual values
		self.assertEqual(parsed["activity_type"], "outgoing_call")
		self.assertEqual(parsed["_duration"], "3m")
		# _caller and _receiver are dicts with label and image
		self.assertIsInstance(parsed["_caller"], dict)
		self.assertEqual(parsed["_caller"]["label"], "Administrator")
		self.assertIsInstance(parsed["_receiver"], dict)
		self.assertEqual(parsed["_receiver"]["label"], "Unknown")  # Phone number resolves to Unknown
		self.assertEqual(parsed["from"], "+1234567890")
		self.assertEqual(parsed["to"], "+0987654321")

	def test_get_call_log_api(self):
		"""Test get_call_log API function"""
		call = create_test_call_log(
			type="Outgoing",
			status="Completed",
			duration=60,
		)

		# Call the API
		result = get_call_log(call.name)

		# Verify result
		self.assertEqual(result["name"], call.name)
		self.assertEqual(result["type"], "Outgoing")
		self.assertEqual(result["status"], "Completed")
		self.assertEqual(result["duration"], 60)
		self.assertEqual(result["tasks"], [])
		self.assertEqual(result["notes"], [])
		for key in ("_duration", "_caller", "_receiver", "_lead", "_deal"):
			self.assertNotIn(key, result)

	def test_get_call_log_denies_user_without_read_access(self):
		"""A logged in user with no call log access must not be able to read one"""
		call = create_test_call_log(type="Outgoing", status="Completed")

		if not frappe.db.exists("User", "no-roles-user@example.com"):
			frappe.get_doc(
				{
					"doctype": "User",
					"email": "no-roles-user@example.com",
					"first_name": "No Roles",
				}
			).insert(ignore_permissions=True)

		frappe.set_user("no-roles-user@example.com")
		try:
			with self.assertRaises(frappe.PermissionError):
				get_call_log(call.name)
		finally:
			frappe.set_user("Administrator")

	def test_get_call_log_hides_lead_user_cannot_read(self):
		"""A user who can read the call log but not its lead must not receive the lead id"""
		lead = frappe.get_doc(
			{
				"doctype": "CRM Lead",
				"first_name": "Restricted Lead",
				"lead_owner": "Administrator",
			}
		).insert()
		sales_user = create_sales_user()
		call = create_test_call_log(
			caller=sales_user, reference_doctype="CRM Lead", reference_docname=lead.name
		)

		frappe.set_user(sales_user)
		try:
			result = get_call_log(call.name)
		finally:
			frappe.set_user("Administrator")

		self.assertEqual(result["name"], call.name)
		self.assertIsNone(result["reference"])

	def test_get_call_log_with_reference_lead(self):
		"""Test get_call_log API with reference to CRM Lead"""
		lead = frappe.get_doc(
			{
				"doctype": "CRM Lead",
				"first_name": "Test Lead",
				"lead_owner": "Administrator",
			}
		).insert()

		call = create_test_call_log(
			reference_doctype="CRM Lead",
			reference_docname=lead.name,
		)

		result = get_call_log(call.name)

		self.assertEqual(
			result["reference"],
			{"doctype": "CRM Lead", "name": lead.name, "title": "Test Lead", "status": lead.status},
		)

	def test_get_call_log_with_reference_deal(self):
		"""Test get_call_log API with reference to CRM Deal"""
		org = frappe.get_doc(
			{
				"doctype": "CRM Organization",
				"organization_name": "Test Org for Call",
			}
		).insert()

		deal = frappe.get_doc(
			{
				"doctype": "CRM Deal",
				"organization": org.name,
				"deal_owner": "Administrator",
			}
		).insert()

		call = create_test_call_log(
			reference_doctype="CRM Deal",
			reference_docname=deal.name,
		)

		result = get_call_log(call.name)

		self.assertEqual(result["reference"]["doctype"], "CRM Deal")
		self.assertEqual(result["reference"]["name"], deal.name)
		self.assertEqual(result["reference"]["title"], org.name)
		self.assertEqual(result["reference"]["status"], deal.status)

	def test_call_log_shows_referenced_lead_when_number_is_shared(self):
		referenced = create_test_lead("Referenced Lead", "+919876500001")
		other = create_test_lead("Other Lead", "+919876500001")
		other.db_set("modified", frappe.utils.add_days(frappe.utils.now(), 1))

		call = create_test_call_log(
			type="Outgoing",
			caller="Administrator",
			to="+919876500001",
			reference_doctype="CRM Lead",
			reference_docname=referenced.name,
		)

		self.assertEqual(get_call_log(call.name)["contact"]["full_name"], "Referenced Lead")

	def test_call_log_without_reference_falls_back_to_number(self):
		create_test_lead("Number Lead", "+919876500002")

		call = create_test_call_log(type="Outgoing", caller="Administrator", to="+919876500002")

		self.assertEqual(get_call_log(call.name)["contact"]["full_name"], "Number Lead")

	def test_call_log_hides_referenced_lead_name_user_cannot_read(self):
		referenced = create_test_lead("Referenced Lead", "+919876500004")
		create_test_lead("Other Lead", "+919876500004")
		sales_user = create_sales_user()
		call = create_test_call_log(
			type="Outgoing",
			caller=sales_user,
			to="+919876500004",
			reference_doctype="CRM Lead",
			reference_docname=referenced.name,
		)

		frappe.set_user(sales_user)
		try:
			result = get_call_log(call.name)
		finally:
			frappe.set_user("Administrator")

		self.assertIsNone(result["contact"])

	def test_call_log_names_deal_without_contacts_from_the_deal(self):
		org = frappe.get_doc({"doctype": "CRM Organization", "organization_name": "Referenced Org"}).insert()
		deal = frappe.get_doc(
			{"doctype": "CRM Deal", "organization": org.name, "deal_owner": "Administrator"}
		).insert()
		create_test_lead("Other Lead", "+919876500005")
		call = create_test_call_log(
			type="Outgoing",
			caller="Administrator",
			to="+919876500005",
			reference_doctype="CRM Deal",
			reference_docname=deal.name,
		)

		self.assertEqual(get_call_log(call.name)["contact"]["full_name"], "Referenced Org")

	def test_call_log_names_deal_from_typed_organization_name(self):
		deal = frappe.get_doc({"doctype": "CRM Deal", "deal_owner": "Administrator"}).insert()
		deal.db_set("organization_name", "Typed Org")
		call = create_test_call_log(reference_doctype="CRM Deal", reference_docname=deal.name)

		self.assertEqual(get_call_log(call.name)["contact"]["full_name"], "Typed Org")

	def test_deal_call_names_the_contact_with_the_number(self):
		deal = create_test_deal_with_contacts(
			("Primary Person", "+919876500011"), ("Second Person", "+919876500012")
		)
		call = create_test_call_log(
			from_number="+91 98765 00012", reference_doctype="CRM Deal", reference_docname=deal.name
		)

		caller = parse_call_log(call.as_dict())["_caller"]
		self.assertEqual(caller["label"], "Second Person")
		self.assertEqual(caller["contact"], deal.contacts[1].contact)
		self.assertEqual(get_call_log(call.name)["contact"]["full_name"], "Second Person")

	def test_missed_deal_call_inbox_row_names_the_contact_with_the_number(self):
		deal = create_test_deal_with_contacts(
			("Primary Person", "+919876500017"), ("Second Person", "+919876500018")
		)
		call = create_test_call_log(
			from_number="+919876500018",
			status="No Answer",
			reference_doctype="CRM Deal",
			reference_docname=deal.name,
		)

		message = call.get_inbox_message("CRM Deal", deal.name, call.creation)
		self.assertEqual((message.sender, message.sender_name), ("+919876500018", "Second Person"))

	def test_deal_call_matches_a_contacts_other_listed_phone(self):
		deal = create_test_deal_with_contacts(
			("Primary Person", "+919876500019"), ("Second Person", "+919876500020")
		)
		second = frappe.get_doc("Contact", deal.contacts[1].contact)
		second.append("phone_nos", {"phone": "+919876500021"})
		second.save()
		call = create_test_call_log(
			from_number="+919876500021", reference_doctype="CRM Deal", reference_docname=deal.name
		)

		self.assertEqual(parse_call_log(call.as_dict())["_caller"]["label"], "Second Person")

	def test_deal_call_from_a_withheld_number_names_no_contact(self):
		deal = create_test_deal_with_contacts(("Primary Person", "+919876500022"))
		call = create_test_call_log(reference_doctype="CRM Deal", reference_docname=deal.name).as_dict()
		# telephony providers send this in place of a hidden caller's number
		call["from"] = "anonymous"

		self.assertEqual(parse_call_log(call)["_caller"]["label"], "Unknown")

	def test_deal_call_from_another_number_names_no_contact(self):
		deal = create_test_deal_with_contacts(("Primary Person", "+919876500013"))
		call = create_test_call_log(
			type="Outgoing",
			caller="Administrator",
			to="+919876500014",
			reference_doctype="CRM Deal",
			reference_docname=deal.name,
		)

		self.assertEqual(
			parse_call_log(call.as_dict())["_receiver"], {"label": "Unknown", "image": None, "contact": None}
		)
		self.assertIsNone(get_call_log(call.name)["contact"])

	def test_deal_call_without_a_number_names_the_primary_contact(self):
		deal = create_test_deal_with_contacts(
			("Second Person", "+919876500016"), ("Primary Person", "+919876500015"), primary=1
		)
		call = create_test_call_log(from_number="", reference_doctype="CRM Deal", reference_docname=deal.name)

		self.assertEqual(parse_call_log(call.as_dict())["_caller"]["label"], "Primary Person")

	def test_get_call_log_prefers_reference_over_linked_lead(self):
		referenced = create_test_lead("Referenced Lead", "+919876500003")
		other = create_test_lead("Other Lead", "+919876500003")

		call = create_test_call_log(reference_doctype="CRM Lead", reference_docname=referenced.name)
		call.link_with_reference_doc("CRM Lead", other.name)
		call.save()

		self.assertEqual(get_call_log(call.name)["reference"]["name"], referenced.name)

	def test_get_call_log_with_linked_task(self):
		"""Test get_call_log API with linked CRM Task"""
		call = create_test_call_log()

		# Create and link a task
		task = frappe.get_doc(
			{
				"doctype": "CRM Task",
				"title": "Follow up call",
				"assigned_to": "Administrator",
			}
		).insert()

		call.link_with_reference_doc("CRM Task", task.name)
		call.save()

		result = get_call_log(call.name)

		# Verify task is in results
		self.assertEqual(len(result["tasks"]), 1)
		self.assertEqual(result["tasks"][0]["name"], task.name)
		self.assertEqual(result["tasks"][0]["title"], "Follow up call")

	def test_get_call_log_returns_all_linked_tasks_beyond_default_page_length(self):
		"""Linked records must not be cut off by the framework's default list page length"""
		call = create_test_call_log()
		task_count = 25

		for i in range(task_count):
			task = frappe.get_doc(
				{
					"doctype": "CRM Task",
					"title": f"Follow up {i}",
					"assigned_to": "Administrator",
				}
			).insert()
			call.link_with_reference_doc("CRM Task", task.name)
		call.save()

		result = get_call_log(call.name)

		self.assertEqual(len(result["tasks"]), task_count)
		self.assertEqual(result["task_count"], task_count)

	def test_create_lead_from_call_log_basic(self):
		"""Test creating a lead from call log"""
		call = create_test_call_log(
			type="Incoming",
			from_number="+1234567890",
		)

		# Create lead from call log
		lead_name = create_lead_from_call_log(
			call_log=call.name,
			lead_details={"first_name": "John", "last_name": "Doe"},
		)

		# Verify lead was created
		self.assertTrue(frappe.db.exists("CRM Lead", lead_name))
		lead = frappe.get_doc("CRM Lead", lead_name)
		self.assertEqual(lead.first_name, "John")
		self.assertEqual(lead.last_name, "Doe")
		self.assertEqual(lead.mobile_no, "+1234567890")

		# Verify call log was linked
		call.reload()
		self.assertTrue(call.has_link("CRM Lead", lead_name))

	def test_create_lead_from_call_log_with_owner(self):
		"""Test creating lead from call log with specific owner"""
		call = create_test_call_log(
			type="Outgoing",
			to="+9876543210",
		)

		lead_name = create_lead_from_call_log(
			call_log=call.name,
			lead_details={"first_name": "Jane", "lead_owner": "Administrator"},
		)

		lead = frappe.get_doc("CRM Lead", lead_name)
		self.assertEqual(lead.lead_owner, "Administrator")

	def test_create_lead_from_call_log_no_details(self):
		"""Test creating lead from call log without lead details"""
		call = create_test_call_log(
			type="Incoming",
			from_number="+1112223333",
		)

		lead_name = create_lead_from_call_log(call_log=call.name)

		# Verify lead was created with default name
		lead = frappe.get_doc("CRM Lead", lead_name)
		self.assertTrue(lead.first_name.startswith("Lead from call"))
		self.assertEqual(lead.mobile_no, "+1112223333")

	def test_create_lead_from_call_log_invalid_call_log(self):
		"""Test that invalid call log throws error"""
		with self.assertRaises(frappe.DoesNotExistError):
			create_lead_from_call_log(call_log="invalid_name")

	def test_create_lead_from_call_log_permission_check(self):
		"""Test that permission is checked when creating lead from call log"""
		create_test_call_log()

		# Verify that empty call log throws error
		with self.assertRaises(frappe.ValidationError):
			create_lead_from_call_log(call_log="")

	def test_call_log_status_filtering(self):
		"""Test that call logs can be filtered by status"""
		# Create calls with different statuses
		completed_call = create_test_call_log(status="Completed", type="Incoming")
		failed_call = create_test_call_log(status="Failed", type="Outgoing")
		busy_call = create_test_call_log(status="Busy", type="Incoming")

		# Verify statuses are set correctly
		self.assertEqual(completed_call.status, "Completed")
		self.assertEqual(failed_call.status, "Failed")
		self.assertEqual(busy_call.status, "Busy")

		# Test filtering by status
		completed_logs = frappe.get_all("CRM Call Log", filters={"status": "Completed"})
		failed_logs = frappe.get_all("CRM Call Log", filters={"status": "Failed"})

		self.assertGreaterEqual(len(completed_logs), 1)
		self.assertGreaterEqual(len(failed_logs), 1)

		# Verify our specific calls are in the right filtered lists
		completed_names = [log.name for log in completed_logs]
		failed_names = [log.name for log in failed_logs]

		self.assertIn(completed_call.name, completed_names)
		self.assertIn(failed_call.name, failed_names)
		self.assertNotIn(busy_call.name, completed_names)
		self.assertNotIn(busy_call.name, failed_names)

	def test_call_log_with_telephony_medium(self):
		"""Test call log with different telephony mediums"""
		call = create_test_call_log(telephony_medium="Twilio")
		self.assertEqual(call.telephony_medium, "Twilio")

		call2 = create_test_call_log(telephony_medium="Exotel")
		self.assertEqual(call2.telephony_medium, "Exotel")

	def test_recording_credentials_manual_medium_needs_no_auth(self):
		"""A manually added recording is fetched as-is, with no provider auth."""
		self.assertIsNone(_get_recording_credentials("Manual"))

	def test_recording_credentials_unknown_medium_returns_none(self):
		"""An empty/unrecognized medium must not raise; it just skips auth."""
		self.assertIsNone(_get_recording_credentials(""))
		self.assertIsNone(_get_recording_credentials(None))

	def test_recording_credentials_twilio_unconfigured_returns_none(self):
		"""Twilio without a configured secret falls back to no auth instead of raising.

		Regression: get_password used to raise when the secret was unset, which made
		the recording proxy 500 and the UI show "Recording not available".
		"""
		settings = MagicMock()
		settings.api_key = "ACxxxxxxxx"
		settings.get_password.return_value = None
		with patch("crm.integrations.recording.frappe.get_single", return_value=settings):
			self.assertIsNone(_get_recording_credentials("Twilio"))

	def test_recording_credentials_twilio_configured_returns_tuple(self):
		"""Twilio with both key and secret set yields the auth pair."""
		settings = MagicMock()
		settings.api_key = "ACxxxxxxxx"
		settings.get_password.return_value = "twilio_secret"
		with patch("crm.integrations.recording.frappe.get_single", return_value=settings):
			self.assertEqual(_get_recording_credentials("Twilio"), ("ACxxxxxxxx", "twilio_secret"))

	def test_recording_credentials_exotel_configured_returns_tuple(self):
		"""Exotel with both key and token set yields the auth pair."""
		settings = MagicMock()
		settings.api_key = "exotel_key"
		settings.get_password.return_value = "exotel_token"
		with patch("crm.integrations.recording.frappe.get_single", return_value=settings):
			self.assertEqual(_get_recording_credentials("Exotel"), ("exotel_key", "exotel_token"))

	def test_recording_proxy_auth_for_edited_url(self):
		sales_user = create_sales_user()
		call = create_test_call_log(
			caller=sales_user,
			telephony_medium="Twilio",
			recording_url="https://api.twilio.com/2010-04-01/Accounts/AC1/Recordings/RE1",
		)
		frappe.set_user(sales_user)
		try:
			doc = frappe.get_doc("CRM Call Log", call.name)
			doc.recording_url = "http://example.com/recording.mp3"
			doc.save()
			self.assertIsNone(_proxy_recording_auth(call.name))
		finally:
			frappe.set_user("Administrator")

	def test_recording_proxy_auth_for_provider_url(self):
		urls = {
			"Twilio": "https://api.twilio.com/2010-04-01/Accounts/AC1/Recordings/RE1",
			"Exotel": "https://recordings.exotel.com/exotelrecordings/acme/abc.mp3",
		}
		for medium, url in urls.items():
			call = create_test_call_log(telephony_medium=medium, recording_url=url)
			self.assertEqual(_proxy_recording_auth(call.name), ("key", "secret"))

	def test_recording_proxy_auth_for_http_url(self):
		call = create_test_call_log(
			telephony_medium="Twilio",
			recording_url="http://api.twilio.com/2010-04-01/Accounts/AC1/Recordings/RE1",
		)
		self.assertIsNone(_proxy_recording_auth(call.name))


class TestCallLogApi(IntegrationTestCase):
	def tearDown(self):
		frappe.db.rollback()

	def test_get_call_log_names_the_other_party(self):
		create_test_lead("Number Lead", "+919876500010")
		call = create_test_call_log(type="Incoming", receiver="Administrator", from_number="+919876500010")

		result = get_call_log(call.name)

		self.assertEqual(result["contact"], {"full_name": "Number Lead", "image": None})
		self.assertEqual(result["from"], "+919876500010")
		self.assertEqual(result["receiver"], "Administrator")
		self.assertEqual(result["telephony_medium"], "Manual")

	def test_get_call_log_gives_a_note_as_short_text(self):
		call = create_test_call_log()
		note = frappe.get_doc(
			{"doctype": "FCRM Note", "title": "Call note", "content": f"<p>{'word ' * 100}</p>"}
		).insert()
		call.db_set("note", note.name)
		call.reload()
		call.link_with_reference_doc("FCRM Note", note.name)
		call.save()

		result = get_call_log(call.name)

		self.assertEqual([n["name"] for n in result["notes"]], [note.name])
		self.assertEqual(result["note_count"], 1)
		self.assertTrue(result["notes"][0]["content"].startswith("word word"))
		self.assertEqual(len(result["notes"][0]["content"]), crm_call_log.NOTE_TEXT_LENGTH)

	def test_get_call_log_lists_at_most_the_limit(self):
		call = create_test_call_log()
		with patch.object(crm_call_log, "LINKED_LIMIT", 2):
			for i in range(3):
				task = frappe.get_doc({"doctype": "CRM Task", "title": f"Task {i}"}).insert()
				call.link_with_reference_doc("CRM Task", task.name)
			call.save()
			result = get_call_log(call.name)

		self.assertEqual([t["title"] for t in result["tasks"]], ["Task 0", "Task 1"])
		self.assertEqual(result["task_count"], 3)

	def test_get_call_log_plays_a_site_file_as_is(self):
		call = create_test_call_log(recording_url="/files/call.mp3")
		self.assertEqual(get_call_log(call.name)["recording_url_path"], "/files/call.mp3")

		remote = create_test_call_log(recording_url="https://api.twilio.com/rec/RE1")
		self.assertIn("get_recording_url?call_log_name=", get_call_log(remote.name)["recording_url_path"])


class TestCallLogDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = crm_call_log
	moved = frozenset({"get_call_log", "create_lead_from_call_log"})

	def test_old_path_returns_the_call_log(self):
		call = create_test_call_log()
		self.assertEqual(crm_call_log.get_call_log(call.name), get_call_log(call.name))


def _proxy_recording_auth(call_log_name):
	from crm.integrations.recording import stream_recording

	upstream = MagicMock(status_code=200, headers={})
	upstream.iter_content.return_value = iter([])
	with (
		patch("crm.integrations.recording._get_recording_credentials", return_value=("key", "secret")),
		patch("crm.integrations.recording._fetch_recording", return_value=upstream) as fetch,
		patch("crm.integrations.recording.frappe.get_request_header", return_value=None),
	):
		stream_recording(call_log_name)
	return fetch.call_args.args[1]


def create_sales_user():
	if not frappe.db.exists("User", "sales-user@example.com"):
		frappe.get_doc(
			{
				"doctype": "User",
				"email": "sales-user@example.com",
				"first_name": "Sales",
				"roles": [{"role": "Sales User"}],
			}
		).insert(ignore_permissions=True)
	return "sales-user@example.com"


def create_test_lead(first_name, mobile_no):
	return frappe.get_doc(
		{
			"doctype": "CRM Lead",
			"first_name": first_name,
			"mobile_no": mobile_no,
			"lead_owner": "Administrator",
		}
	).insert()


def create_test_deal_with_contacts(*people, primary=0):
	"""A deal with a Contact per (full name, mobile number); the one at index `primary` is its primary contact."""
	contacts = []
	for full_name, mobile_no in people:
		first_name, last_name = full_name.split(" ")
		contact = frappe.get_doc(
			{
				"doctype": "Contact",
				"first_name": first_name,
				"last_name": last_name,
				"phone_nos": [{"phone": mobile_no, "is_primary_mobile_no": 1}],
			}
		).insert()
		contacts.append({"contact": contact.name, "is_primary": int(len(contacts) == primary)})
	return frappe.get_doc(
		{"doctype": "CRM Deal", "deal_owner": "Administrator", "contacts": contacts}
	).insert()


def create_test_call_log(**kwargs):
	"""Helper function to create a CRM Call Log for testing"""
	import uuid

	# Generate unique ID if not provided (required for autoname)
	unique_id = kwargs.pop("id", str(uuid.uuid4())[:10])

	# Handle special field name mapping
	if "from_number" in kwargs:
		kwargs["from"] = kwargs.pop("from_number")

	# Set defaults for required fields
	data = {
		"doctype": "CRM Call Log",
		"id": unique_id,
		"type": "Incoming",
		"status": "Completed",
		"to": "+1234567890",
		"from": "+0987654321",
	}

	# Update with all provided kwargs
	data.update(kwargs)

	call_log = frappe.get_doc(data)
	call_log.insert()
	return call_log
