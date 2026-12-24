import frappe
from frappe.desk.form.assign_to import add as assign_add
from frappe.desk.form.assign_to import remove as assign_remove
from frappe.desk.form.utils import update_comment
from frappe.tests import IntegrationTestCase

from crm.api.activity import add_comment
from crm.api.generic_pages import doctype_opens_in_crm
from crm.fcrm.doctype.crm_deal.test_crm_deal import create_test_deal
from crm.fcrm.doctype.crm_notification.crm_notification import get_record_title
from crm.permissions.test_org_hierarchy import make_user

NOTE_OWNER = "crm.hooks.owner@example.com"
OTHER_USER = "crm.hooks.other@example.com"
THIRD_USER = "crm.hooks.third@example.com"


def mention(user: str) -> str:
	return (
		f'<p>Look <span class="mention" data-type="mention" data-id="{user}" data-label="{user}">'
		f"@{user}</span></p>"
	)


def get_notifications(user: str, notification_type: str, reference_name: str) -> list:
	return frappe.get_all(
		"CRM Notification",
		filters={"to_user": user, "type": notification_type, "reference_name": reference_name},
		fields=["notification_text", "reference_doctype", "reference_name", "notification_type_doctype"],
		order_by="creation desc",
	)


class TestHooksForGenericDoctypes(IntegrationTestCase):
	"""Mentions and assignments on a doctype CRM has no page of its own for (Note)."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		for user in (NOTE_OWNER, OTHER_USER):
			make_user(user, roles=["Sales User"])

	def setUp(self):
		frappe.set_user(NOTE_OWNER)
		self.note = frappe.get_doc({"doctype": "Note", "title": "Plan <b>Q3</b>"}).insert()

	def tearDown(self):
		frappe.set_user("Administrator")

	def test_opens_in_crm_check(self):
		self.assertTrue(doctype_opens_in_crm("Note"))
		self.assertTrue(doctype_opens_in_crm("CRM Lead"))
		self.assertFalse(doctype_opens_in_crm("System Settings"))
		self.assertFalse(doctype_opens_in_crm("Has Role"))
		self.assertFalse(doctype_opens_in_crm("No Such DocType"))
		self.assertFalse(doctype_opens_in_crm(None))

	def test_missing_doctype_leaves_no_error_message(self):
		frappe.clear_messages()
		self.assertFalse(doctype_opens_in_crm("No Such DocType"))
		self.assertEqual(get_record_title("No Such DocType", "gone-1"), "gone-1")
		self.assertEqual(frappe.message_log, [])

	def test_mention_notifies_with_doctype_and_escaped_title(self):
		add_comment("Note", self.note.name, mention(OTHER_USER))

		[notification] = get_notifications(OTHER_USER, "Mention", self.note.name)
		self.assertEqual(
			(notification.reference_doctype, notification.reference_name), ("Note", self.note.name)
		)
		self.assertEqual(notification.notification_type_doctype, "Comment")
		self.assertIn("<span>mentioned you in Note</span>", notification.notification_text)
		self.assertIn("Plan &lt;b&gt;Q3&lt;/b&gt;", notification.notification_text)

	def test_mention_on_a_single_doctype_does_not_notify(self):
		frappe.set_user("Administrator")
		frappe.get_doc(
			{
				"doctype": "Comment",
				"comment_type": "Comment",
				"reference_doctype": "System Settings",
				"reference_name": "System Settings",
				"content": mention(OTHER_USER),
			}
		).insert(ignore_permissions=True)

		self.assertEqual(get_notifications(OTHER_USER, "Mention", "System Settings"), [])

	def test_assignment_and_its_removal_notify_the_assignee(self):
		assign_add({"assign_to": [OTHER_USER], "doctype": "Note", "name": self.note.name})
		[notification] = get_notifications(OTHER_USER, "Assignment", self.note.name)
		self.assertEqual(
			(notification.reference_doctype, notification.reference_name), ("Note", self.note.name)
		)
		self.assertIn("assigned a Note", notification.notification_text)
		self.assertIn("Plan &lt;b&gt;Q3&lt;/b&gt;", notification.notification_text)

		assign_remove("Note", self.note.name, OTHER_USER)
		removed = get_notifications(OTHER_USER, "Assignment", self.note.name)[0]
		self.assertIn("Your assignment on Note", removed.notification_text)

	def test_record_with_a_notification_can_be_deleted(self):
		assign_add({"assign_to": [OTHER_USER], "doctype": "Note", "name": self.note.name})
		self.assertTrue(get_notifications(OTHER_USER, "Assignment", self.note.name))

		frappe.delete_doc("Note", self.note.name)
		self.assertFalse(frappe.db.exists("Note", self.note.name))

	def test_direct_todo_follows_desk_rules(self):
		"""CRM's write check stays on Lead and Deal; other doctypes keep Desk's ToDo rules."""
		frappe.set_user("Administrator")
		# public: every Desk User reads it, only its owner writes it
		public_note = frappe.get_doc({"doctype": "Note", "title": "Public", "public": 1}).insert()
		frappe.set_user(OTHER_USER)
		self.assertFalse(frappe.has_permission("Note", "write", public_note.name))
		frappe.get_doc(
			{
				"doctype": "ToDo",
				"description": "Take it",
				"allocated_to": OTHER_USER,
				"reference_type": "Note",
				"reference_name": public_note.name,
			}
		).insert()


class TestLeadHooksUnchanged(IntegrationTestCase):
	"""Lead mentions and assignments keep their notification text."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		make_user(OTHER_USER, roles=["Sales User"])

	def setUp(self):
		frappe.set_user("Administrator")
		self.lead = frappe.get_doc(
			{"doctype": "CRM Lead", "first_name": "Hooks", "last_name": "Lead"}
		).insert()
		self.owner_name = frappe.get_cached_value("User", "Administrator", "full_name")

	def test_mention_text(self):
		add_comment("CRM Lead", self.lead.name, mention(OTHER_USER))

		[notification] = get_notifications(OTHER_USER, "Mention", self.lead.name)
		self.assertEqual(
			notification.notification_text,
			f"""
            <div class="mb-2 leading-5 text-ink-gray-5">
                <span class="font-medium text-ink-gray-9">{self.owner_name}</span>
                <span>mentioned you in lead</span>
                <span class="font-medium text-ink-gray-9">Hooks Lead</span>
            </div>
        """,
		)

	def test_assignment_text(self):
		assign_add({"assign_to": [OTHER_USER], "doctype": "CRM Lead", "name": self.lead.name})

		[notification] = get_notifications(OTHER_USER, "Assignment", self.lead.name)
		self.assertEqual(
			notification.notification_text,
			f"""
            <div class="mb-2 leading-5 text-ink-gray-5">
                <span class="font-medium text-ink-gray-9">{self.owner_name}</span>
                <span>assigned a lead <span class="font-medium text-ink-gray-9">Hooks Lead</span> to you</span>
            </div>
        """,
		)
		self.assertEqual(frappe.db.get_value("CRM Lead", self.lead.name, "lead_owner"), OTHER_USER)

	def test_deal_assignment_text(self):
		deal = create_test_deal(organization="Hooks Deal Org")
		assign_add({"assign_to": [OTHER_USER], "doctype": "CRM Deal", "name": deal.name})

		[notification] = get_notifications(OTHER_USER, "Assignment", deal.name)
		self.assertIn(
			'<span>assigned a deal <span class="font-medium text-ink-gray-9">Hooks Deal Org</span> to you</span>',
			notification.notification_text,
		)


class TestCommentMentionEdits(IntegrationTestCase):
	"""Editing a comment notifies only the people it newly mentions."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		for user in (NOTE_OWNER, OTHER_USER, THIRD_USER):
			make_user(user, roles=["Sales User"])

	def setUp(self):
		frappe.set_user(NOTE_OWNER)
		self.lead = frappe.get_doc(
			{
				"doctype": "CRM Lead",
				"first_name": "Mention",
				"last_name": "Edits",
				"lead_owner": NOTE_OWNER,
			}
		).insert()
		self.comment = add_comment("CRM Lead", self.lead.name, mention(OTHER_USER))

	def tearDown(self):
		frappe.set_user("Administrator")

	def test_new_comment_notifies_the_mentioned_user(self):
		self.assertEqual(len(get_notifications(OTHER_USER, "Mention", self.lead.name)), 1)

	def test_edit_keeping_the_mention_does_not_notify_again(self):
		update_comment(self.comment["name"], mention(OTHER_USER).replace("Look", "Look again"))

		self.assertEqual(len(get_notifications(OTHER_USER, "Mention", self.lead.name)), 1)

	def test_edit_after_the_notification_is_deleted_does_not_notify_again(self):
		frappe.db.delete("CRM Notification", {"to_user": OTHER_USER, "reference_name": self.lead.name})

		update_comment(self.comment["name"], mention(OTHER_USER).replace("Look", "Look again"))

		self.assertEqual(get_notifications(OTHER_USER, "Mention", self.lead.name), [])

	def test_mention_removed_and_added_back_does_not_notify_again(self):
		update_comment(self.comment["name"], "<p>Never mind</p>")
		update_comment(self.comment["name"], mention(OTHER_USER).replace("Look", "Look again"))

		self.assertEqual(len(get_notifications(OTHER_USER, "Mention", self.lead.name)), 1)

	def test_edit_adding_a_mention_notifies_only_the_new_user(self):
		update_comment(self.comment["name"], mention(OTHER_USER) + mention(THIRD_USER))

		self.assertEqual(len(get_notifications(OTHER_USER, "Mention", self.lead.name)), 1)
		self.assertEqual(len(get_notifications(THIRD_USER, "Mention", self.lead.name)), 1)
