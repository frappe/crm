from unittest.mock import patch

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
			"copy_email_attachments",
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


class TestCopyEmailAttachments(IntegrationTestCase):
	def setUp(self):
		self.deal = create_test_deal(organization="Forward Attachments Org")
		self.email = frappe.get_doc(
			doctype="Communication",
			communication_medium="Email",
			sent_or_received="Received",
			subject="Signed quote",
			sender="lena@example.com",
			content="<p>Attached.</p>",
			reference_doctype="CRM Deal",
			reference_name=self.deal.name,
		).insert(ignore_permissions=True)
		self.file = frappe.get_doc(
			doctype="File",
			file_name="quote.txt",
			content=b"Signed quote",
			is_private=1,
			attached_to_doctype="Communication",
			attached_to_name=self.email.name,
		).insert(ignore_permissions=True)
		# the user's own email: a file they uploaded to the deal goes out with it
		self.sent = frappe.get_doc(
			doctype="Communication",
			communication_medium="Email",
			sent_or_received="Sent",
			subject="Proposal",
			content="<p>Proposal attached.</p>",
			reference_doctype="CRM Deal",
			reference_name=self.deal.name,
		).insert(ignore_permissions=True)
		self.sent_file = frappe.get_doc(
			doctype="File",
			file_name="proposal.txt",
			content=b"Proposal",
			is_private=1,
			attached_to_doctype="Communication",
			attached_to_name=self.sent.name,
		).insert(ignore_permissions=True)
		frappe.db.set_value("Communication", self.sent.name, "owner", "forward-sales@example.com")
		frappe.db.set_value("File", self.sent_file.name, "owner", "forward-sales@example.com")

	def test_returns_copies_that_belong_to_no_record(self):
		result = activity.copy_email_attachments(self.email.name)
		self.assertEqual(set(result), {"attachments", "left_out"})
		self.assertEqual(result["left_out"], [])
		copies = result["attachments"]
		self.assertEqual([set(copy) for copy in copies], [{"name", "file_name", "file_url", "file_type"}])
		copy = frappe.get_doc("File", copies[0]["name"])
		self.assertEqual(
			(copy.file_url, copy.is_private, copy.owner), (self.file.file_url, 1, "Administrator")
		)
		self.assertNotEqual(copy.name, self.file.name)
		self.assertFalse(copy.attached_to_doctype)
		self.assertFalse(
			frappe.db.exists("File", {"attached_to_doctype": "CRM Deal", "attached_to_name": self.deal.name})
		)

	def test_deleting_a_copy_keeps_the_email_file(self):
		copy = activity.copy_email_attachments(self.email.name)["attachments"][0]
		frappe.delete_doc("File", copy["name"])
		# the bytes go only after commit
		frappe.db.after_commit.run()
		self.assertTrue(frappe.db.exists("File", self.file.name))
		self.assertTrue(frappe.get_doc("File", self.file.name).exists_on_disk())

	def test_an_email_without_attachments_gives_none(self):
		frappe.delete_doc("File", self.file.name)
		self.assertEqual(
			activity.copy_email_attachments(self.email.name), {"attachments": [], "left_out": []}
		)

	def test_a_sales_user_can_take_a_copy_off_the_draft(self):
		frappe.set_user(self.make_sales_manager())
		try:
			copy = activity.copy_email_attachments(self.sent.name)["attachments"][0]
			frappe.delete_doc("File", copy["name"])
		finally:
			frappe.set_user("Administrator")
		self.assertTrue(frappe.db.exists("File", self.sent_file.name))

	def test_copies_a_received_email_file_for_a_record_reader(self):
		# whoever reads the deal opens its emails' files, received ones too
		frappe.set_user(self.make_sales_manager())
		try:
			result = activity.copy_email_attachments(self.email.name)
		finally:
			frappe.set_user("Administrator")
		self.assertEqual(result["left_out"], [])
		self.assertEqual(result["attachments"][0]["file_url"], self.file.file_url)

	def make_sales_manager(self):
		user = make_user("forward-sales@example.com")
		frappe.get_doc("User", user).add_roles("Sales Manager")
		return user

	def test_leaves_out_a_file_whose_bytes_are_gone(self):
		frappe.db.set_value("File", self.file.name, "file_url", "/private/files/gone-quote.txt")
		result = activity.copy_email_attachments(self.email.name)
		self.assertEqual(result, {"attachments": [], "left_out": ["quote.txt"]})

	def test_leaves_out_files_past_the_limit(self):
		with patch.object(activity.email, "MAX_FORWARD_ATTACHMENTS", 0):
			result = activity.copy_email_attachments(self.email.name)
		self.assertEqual(result, {"attachments": [], "left_out": ["quote.txt"]})

	def test_an_email_on_no_record_raises(self):
		frappe.db.set_value(
			"Communication", self.email.name, {"reference_doctype": None, "reference_name": None}
		)
		with self.assertRaises(frappe.ValidationError):
			activity.copy_email_attachments(self.email.name)

	def test_a_missing_email_raises(self):
		with self.assertRaises(frappe.DoesNotExistError):
			activity.copy_email_attachments("no-such-email")

	def test_needs_access_to_the_email(self):
		frappe.set_user(make_user("forward-reader@example.com"))
		try:
			with self.assertRaises(frappe.PermissionError):
				activity.copy_email_attachments(self.email.name)
		finally:
			frappe.set_user("Administrator")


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
