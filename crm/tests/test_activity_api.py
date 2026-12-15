import frappe
from frappe.tests import IntegrationTestCase

from crm import api as old_root
from crm.api import activity
from crm.api import comment as old_comment
from crm.api import email as old_email
from crm.api.activity import ui as activity_ui
from crm.api.record import connections
from crm.fcrm.doctype.crm_deal.test_crm_deal import create_test_deal
from crm.tests.test_record_api import AgentApiRules, DeprecatedPathRules


class TestActivityApiRules(AgentApiRules, IntegrationTestCase):
	api_module = activity
	methods = frozenset(
		{
			"add_comment",
			"cancel_scheduled_email",
			"send_scheduled_email_now",
			"get_unsubscribed_emails",
			"find_email_templates",
			"render_email_template",
			"get_events",
			"get_event",
			"delete_event",
			"pin_note",
			"get_call_log",
			"log_call",
		}
	)
	reads = frozenset({"render_email_template", "get_event", "get_call_log"})
	reads_with_post = frozenset({"get_unsubscribed_emails", "find_email_templates", "get_events"})

	def test_reads_are_read_only(self):
		for name in self.reads | self.reads_with_post:
			self.assertTrue(getattr(getattr(activity, name), "read_only", False), name)


class TestActivityUiRules(AgentApiRules, IntegrationTestCase):
	api_module = activity_ui
	methods = frozenset({"get_user_signature", "get_calendar_people"})
	reads = frozenset({"get_user_signature", "get_calendar_people"})


class TestCommentDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = old_comment
	moved = frozenset({"add_comment"})


class TestEmailDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = old_email
	moved = frozenset({"cancel_scheduled_email", "send_scheduled_email_now"})


class TestAddComment(IntegrationTestCase):
	def setUp(self):
		self.deal = create_test_deal(organization="Activity Comment Org")

	def test_returns_the_comment_with_its_fields(self):
		comment = activity.add_comment("CRM Deal", self.deal.name, "<p>Called them</p>")
		self.assertIsInstance(comment, dict)
		self.assertEqual(comment["comment_type"], "Comment")
		self.assertEqual(comment["reference_name"], self.deal.name)
		self.assertTrue(frappe.db.exists("Comment", comment["name"]))

	def test_attaches_files_by_name(self):
		file = frappe.get_doc(
			doctype="File",
			file_name="quote.txt",
			content=b"quote",
			attached_to_doctype="CRM Deal",
			attached_to_name=self.deal.name,
		).insert()
		comment = activity.add_comment("CRM Deal", self.deal.name, "<p>Quote</p>", [file.name])
		attached = frappe.get_all(
			"File",
			filters={"attached_to_doctype": "Comment", "attached_to_name": comment["name"]},
			pluck="file_url",
		)
		self.assertEqual(attached, [file.file_url])

	def test_old_path_adds_the_comment(self):
		comment = old_comment.add_comment("CRM Deal", self.deal.name, "<p>Old path</p>")
		self.assertEqual(frappe.db.get_value("Comment", comment["name"], "content"), "<p>Old path</p>")

	def test_missing_attachment_raises(self):
		comment = activity.add_comment("CRM Deal", self.deal.name, "<p>No file</p>")
		with self.assertRaises(frappe.DoesNotExistError):
			activity.comment.add_attachments(comment["name"], ["no-such-file"])

	def test_attachment_needs_read_access_to_the_file(self):
		file = frappe.get_doc(
			doctype="File", file_name="secret.txt", content=b"secret", is_private=1
		).insert()
		comment = activity.add_comment("CRM Deal", self.deal.name, "<p>Secret</p>")
		user = make_user("activity-file-reader@example.com")
		frappe.set_user(user)
		try:
			with self.assertRaises(frappe.PermissionError):
				activity.comment.add_attachments(comment["name"], [file.name])
		finally:
			frappe.set_user("Administrator")


class TestEvents(IntegrationTestCase):
	def test_takes_the_list_resource_payload(self):
		frappe.get_doc(
			doctype="Event", subject="Payload 4124", starts_on="2026-12-14 10:00:00", event_type="Private"
		).insert()
		rows = frappe.call(
			"crm.api.activity.get_events",
			doctype="Event",
			fields=["name", "subject"],
			filters={"subject": "Payload 4124"},
			order_by="creation desc",
			start=0,
			limit_page_length=20,
			group_by=None,
			debug=False,
			parent=None,
		)
		self.assertEqual([row.subject for row in rows], ["Payload 4124"])


class TestRootDeprecatedValues(IntegrationTestCase):
	def test_old_signature_path_matches(self):
		frappe.db.set_value("User", "Administrator", "email_signature", "Regards")
		self.assertEqual(old_root.get_user_signature(), activity_ui.get_user_signature())

	def test_old_unsubscribed_path_matches(self):
		deal = create_test_deal(organization="Activity Unsubscribe Org")
		frappe.get_doc(
			doctype="Email Unsubscribe",
			email="gone-4124@example.com",
			reference_doctype="CRM Deal",
			reference_name=deal.name,
		).insert()
		emails = ["gone-4124@example.com", "here-4124@example.com"]
		self.assertEqual(
			old_root.get_unsubscribed_emails(emails, "CRM Deal", deal.name),
			["gone-4124@example.com"],
		)
		self.assertEqual(
			activity.get_unsubscribed_emails(emails, "CRM Deal", deal.name), ["gone-4124@example.com"]
		)


def make_user(email):
	if not frappe.db.exists("User", email):
		frappe.get_doc(doctype="User", email=email, first_name="Reader", send_welcome_email=0).insert()
	return email


class TestLogCall(IntegrationTestCase):
	def setUp(self):
		self.lead = frappe.get_doc(
			doctype="CRM Lead", first_name="Caller", last_name="Log Call", mobile_no="+91 98200 11111"
		).insert()
		frappe.db.set_value("User", "Administrator", {"mobile_no": None, "phone": None})

	def test_outgoing_call_with_a_note_and_no_user_number(self):
		call = activity.log_call("CRM Lead", self.lead.name, "Outgoing", 720, "Discussed pricing.")
		self.assertEqual(
			set(call), set(activity.calls.LOGGED_CALL_FIELDS), "response keys are the call log's fields"
		)
		self.assertEqual((call["type"], call["status"], call["duration"]), ("Outgoing", "Completed", 720))
		self.assertEqual((call["from"], call["to"]), (None, "+91 98200 11111"))
		self.assertEqual((call["caller"], call["receiver"]), ("Administrator", None))
		self.assertEqual((call["end_time"] - call["start_time"]).total_seconds(), 720)
		note = frappe.get_doc("FCRM Note", call["note"])
		self.assertEqual((note.reference_doctype, note.reference_docname), ("CRM Lead", self.lead.name))
		self.assertIn("Discussed pricing.", note.content)
		self.assertEqual(frappe.db.get_value("CRM Call Log", call["name"], "telephony_medium"), "Manual")

	def test_incoming_call_takes_the_numbers_the_other_way(self):
		frappe.db.set_value("User", "Administrator", "phone", "+91 80000 00001")
		call = activity.log_call("CRM Lead", self.lead.name, "Incoming", 60)
		self.assertEqual((call["from"], call["to"]), ("+91 98200 11111", "+91 80000 00001"))
		self.assertEqual((call["caller"], call["receiver"], call["note"]), (None, "Administrator", None))

	def test_given_numbers_win(self):
		call = activity.log_call(
			"CRM Lead",
			self.lead.name,
			"Outgoing",
			0,
			status="No Answer",
			from_number="+1 555 0100",
			to_number="+1 555 0199",
		)
		self.assertEqual(
			(call["from"], call["to"], call["status"]), ("+1 555 0100", "+1 555 0199", "No Answer")
		)

	def test_duration_out_of_range_raises(self):
		for duration in (-5, 10**12):
			with self.assertRaises(frappe.ValidationError):
				activity.log_call("CRM Lead", self.lead.name, "Outgoing", duration)

	def test_call_title_leaves_out_a_missing_number(self):
		call = activity.log_call("CRM Lead", self.lead.name, "Outgoing", 60)
		self.assertEqual(connections.get_call_title(call), "Call to +91 98200 11111")
		self.assertEqual(connections.get_call_title({"from": "+1", "to": "+2"}), "Call from +1 to +2")

	def test_needs_write_access_to_the_record(self):
		frappe.set_user(make_user("log-call-reader@example.com"))
		try:
			with self.assertRaises(frappe.PermissionError):
				activity.log_call("CRM Lead", self.lead.name, "Outgoing", 60)
		finally:
			frappe.set_user("Administrator")

	def test_a_phone_integration_log_still_needs_both_numbers(self):
		call = frappe.get_doc(doctype="CRM Call Log", type="Outgoing", status="Completed", to="+1 555 0199")
		call.telephony_medium = "Twilio"
		with self.assertRaises(frappe.ValidationError):
			call.insert()


class TestActivityUi(IntegrationTestCase):
	def test_signature_is_html_under_a_break_or_none(self):
		frappe.db.set_value("User", "Administrator", "email_signature", "Regards,\nAdmin")
		self.assertEqual(activity_ui.get_user_signature(), '<br><p class="signature">Regards,\nAdmin</p>')

	def test_calendar_people_include_the_user(self):
		self.assertIn(frappe.session.user, activity_ui.get_calendar_people())
