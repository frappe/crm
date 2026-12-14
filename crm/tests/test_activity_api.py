import frappe
from frappe.tests import IntegrationTestCase

from crm import api as old_root
from crm.api import activity
from crm.api import comment as old_comment
from crm.api import email as old_email
from crm.api.activity import ui as activity_ui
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


class TestActivityUi(IntegrationTestCase):
	def test_signature_is_html_under_a_break_or_none(self):
		frappe.db.set_value("User", "Administrator", "email_signature", "Regards,\nAdmin")
		self.assertEqual(activity_ui.get_user_signature(), '<br><p class="signature">Regards,\nAdmin</p>')

	def test_calendar_people_include_the_user(self):
		self.assertIn(frappe.session.user, activity_ui.get_calendar_people())
