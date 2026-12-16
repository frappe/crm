from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from crm.api.me import get_notifications, get_unread_count, mark_as_read
from crm.api.me.notifications import NOTIFICATIONS_PAGE_LENGTH
from crm.tests import load_crm_user_test_records

USER1 = "crm.user1@example.com"
USER2 = "crm.user2@example.com"
SENDER = "crm.admin@example.com"


def make_notification(to_user, **kwargs):
	doc = frappe.get_doc(
		{
			"doctype": "CRM Notification",
			"from_user": SENDER,
			"to_user": to_user,
			"type": "Mention",
			"message": "mentioned you",
			**kwargs,
		}
	)
	doc.flags.ignore_links = True
	return doc.insert(ignore_permissions=True)


class TestNotificationsAPI(IntegrationTestCase):
	def setUp(self):
		frappe.db.delete("CRM Notification", {"to_user": ["in", [USER1, USER2]]})

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def test_list_is_capped_and_newest_first(self):
		for _ in range(NOTIFICATIONS_PAGE_LENGTH + 5):
			make_notification(USER1)

		frappe.set_user(USER1)
		notifications = get_notifications()

		self.assertEqual(len(notifications), NOTIFICATIONS_PAGE_LENGTH)
		creations = [n["creation"] for n in notifications]
		self.assertEqual(creations, sorted(creations, reverse=True))

	def test_list_shows_only_own_notifications_with_sender_name(self):
		make_notification(USER1)
		make_notification(USER2)

		frappe.set_user(USER1)
		notifications = get_notifications()

		self.assertEqual({n["to_user"] for n in notifications}, {USER1})
		self.assertEqual(
			notifications[0]["from_user"]["full_name"], frappe.db.get_value("User", SENDER, "full_name")
		)

	def test_unread_count_includes_notifications_past_the_page(self):
		for _ in range(NOTIFICATIONS_PAGE_LENGTH + 5):
			make_notification(USER1)
		make_notification(USER1, read=1)

		frappe.set_user(USER1)
		self.assertEqual(get_unread_count(), NOTIFICATIONS_PAGE_LENGTH + 5)

	def test_mark_all_as_read_touches_only_own_and_sends_one_event(self):
		for _ in range(3):
			make_notification(USER1)
		make_notification(USER2)

		frappe.set_user(USER1)
		with patch("crm.api.me.frappe.publish_realtime") as publish:
			mark_as_read()

		self.assertEqual(get_unread_count(), 0)
		self.assertEqual(frappe.db.count("CRM Notification", {"to_user": USER2, "read": 0}), 1)
		publish.assert_called_once_with("crm_notification", user=USER1, after_commit=True)

	def test_mark_one_doc_as_read(self):
		make_notification(USER1, notification_type_doctype="Comment", notification_type_doc="COMMENT-1")
		make_notification(USER1, notification_type_doctype="Comment", notification_type_doc="COMMENT-2")

		frappe.set_user(USER1)
		mark_as_read("COMMENT-1")

		unread = frappe.get_all(
			"CRM Notification", {"to_user": USER1, "read": 0}, pluck="notification_type_doc"
		)
		self.assertEqual(unread, ["COMMENT-2"])

	def test_mark_unknown_doc_as_read_changes_nothing(self):
		make_notification(USER1)

		frappe.set_user(USER1)
		mark_as_read("NO-SUCH-COMMENT")

		self.assertEqual(get_unread_count(), 1)

	def test_row_carries_record_title_sender_and_plain_preview(self):
		deal = make_deal(USER1, "Pratham Tech")
		organization = frappe.db.get_value("CRM Deal", deal.name, "organization")
		email = make_email(deal, "Asha Rao")
		make_reply_notification(USER1, email, deal, message="Re: Pricing &amp; <b>seats</b>")

		frappe.set_user(USER1)
		row = get_notifications()[0]

		self.assertEqual(row["title"], organization or "Pratham Tech")
		self.assertEqual(row["sender"], "Asha Rao")
		self.assertEqual(row["preview"], "Re: Pricing & seats")

	def test_row_hides_title_and_sender_of_a_record_the_user_cannot_read(self):
		hidden = make_deal(USER2, "Hidden Corp")
		email = make_email(hidden, "Hidden Customer")
		make_reply_notification(USER1, email, hidden)

		frappe.set_user(USER1)
		self.assertFalse(frappe.has_permission("CRM Deal", "read", hidden.name))
		row = get_notifications()[0]

		self.assertEqual(row["title"], hidden.name)
		self.assertIsNone(row["sender"])

	def test_row_hides_sender_of_an_email_on_another_record(self):
		mine = make_deal(USER1, "Mine Ltd")
		email = make_email(make_deal(USER2, "Hidden Corp"), "Hidden Customer")
		make_reply_notification(USER1, email, mine)

		frappe.set_user(USER1)
		row = get_notifications()[0]

		self.assertEqual(
			row["title"], frappe.db.get_value("CRM Deal", mine.name, "organization") or "Mine Ltd"
		)
		self.assertIsNone(row["sender"])

	def test_whatsapp_sender_only_on_a_record_the_user_can_read(self):
		if not frappe.db.table_exists("WA Message"):
			self.skipTest("WhatsApp app not installed")
		mine = make_deal(USER1, "Mine Ltd")
		hidden = make_deal(USER2, "Hidden Corp")
		on_mine = make_whatsapp_message(mine, "Wa Customer")
		on_hidden = make_whatsapp_message(hidden, "Hidden Wa Customer")
		for message, deal in ((on_mine, mine), (on_hidden, hidden), (on_hidden, mine)):
			make_notification(
				USER1,
				type="Reply",
				from_user=None,
				notification_type_doctype="WA Message",
				notification_type_doc=message,
				reference_doctype="CRM Deal",
				reference_name=deal.name,
			)

		frappe.set_user(USER1)
		senders = {(n["notification_type_doc"], n["document_name"]): n["sender"] for n in get_notifications()}

		self.assertEqual(senders[(on_mine, mine.name)], "Wa Customer")
		self.assertIsNone(senders[(on_hidden, hidden.name)])
		self.assertIsNone(senders[(on_hidden, mine.name)])

	def test_user_cannot_point_own_notification_at_another_record(self):
		mine = make_deal(USER1, "Mine Ltd")
		hidden = make_deal(USER2, "Hidden Corp")
		notification = make_reply_notification(USER1, make_email(mine, "Asha Rao"), mine)

		frappe.set_user(USER1)
		for field, value in (
			("reference_name", hidden.name),
			("notification_type_doc", make_email(hidden, "Hidden Customer").name),
		):
			doc = frappe.get_doc("CRM Notification", notification.name)
			doc.set(field, value)
			with self.assertRaises(frappe.PermissionError):
				doc.save()
		# marking it read is still the user's to do
		doc = frappe.get_doc("CRM Notification", notification.name)
		doc.read = 1
		doc.save()

	def test_system_manager_and_server_can_change_references(self):
		mine = make_deal(USER1, "Mine Ltd")
		other = make_deal(USER2, "Other Ltd")
		notification = make_reply_notification(USER1, make_email(mine, "Asha Rao"), mine)

		doc = frappe.get_doc("CRM Notification", notification.name)
		doc.reference_name = other.name
		doc.save(ignore_permissions=True)

		frappe.set_user("crm.admin@example.com")
		doc = frappe.get_doc("CRM Notification", notification.name)
		doc.reference_name = mine.name
		doc.save()
		self.assertEqual(frappe.db.get_value("CRM Notification", doc.name, "reference_name"), mine.name)

	def test_sales_manager_can_change_references(self):
		load_crm_user_test_records()
		manager = "crm.manager@example.com"
		mine = make_deal(USER1, "Mine Ltd")
		other = make_deal(USER2, "Other Ltd")
		notification = make_reply_notification(manager, make_email(mine, "Asha Rao"), mine)

		frappe.set_user(manager)
		doc = frappe.get_doc("CRM Notification", notification.name)
		doc.reference_name = other.name
		doc.save()
		self.assertEqual(frappe.db.get_value("CRM Notification", doc.name, "reference_name"), other.name)

	def test_row_names_its_record_for_any_doctype(self):
		todo = frappe.get_doc({"doctype": "ToDo", "description": "Call Ada", "allocated_to": USER1}).insert()
		make_notification(USER1, reference_doctype="ToDo", reference_name=todo.name)

		frappe.set_user(USER1)
		row = get_notifications()[0]

		# the client opens it with its URL helper, on the record's CRM page
		self.assertEqual((row["document_type"], row["document_name"]), ("ToDo", todo.name))
		self.assertEqual(row["title"], "Call Ada")

	def test_response_contract(self):
		"""Keys and types of crm.api.me.get_notifications."""
		make_notification(USER1, reference_doctype="CRM Deal", reference_name="CRM-DEAL-1")

		frappe.set_user(USER1)
		row = get_notifications()[0]

		self.assertEqual(
			set(row),
			{
				"creation",
				"from_user",
				"type",
				"to_user",
				"read",
				"hash",
				"notification_text",
				"notification_type_doctype",
				"notification_type_doc",
				"reference_doctype",
				"reference_name",
				"title",
				"sender",
				"preview",
				"route_name",
				"document_type",
				"document_name",
			},
		)
		self.assertEqual(set(row["from_user"]), {"name", "full_name"})
		for key in ("type", "to_user", "hash", "title", "preview", "document_type", "document_name"):
			self.assertIsInstance(row[key], str, key)
		# deprecated keys keep their old values
		self.assertEqual((row["reference_doctype"], row["route_name"]), ("deal", "Deal"))
		self.assertEqual((row["document_type"], row["document_name"]), ("CRM Deal", "CRM-DEAL-1"))

	def test_preview_falls_back_to_notification_text(self):
		make_notification(
			USER1,
			type="Assignment",
			message="raw message",
			notification_text='<div class="mb-2"><span>Ankush assigned you a task</span></div>',
		)

		frappe.set_user(USER1)
		row = get_notifications()[0]

		self.assertEqual(row["preview"], "Ankush assigned you a task")
		self.assertIsNone(row["sender"])

	def test_mark_several_docs_as_read(self):
		for name in ("MSG-1", "MSG-2", "MSG-3"):
			make_notification(USER1, notification_type_doctype="Comment", notification_type_doc=name)

		frappe.set_user(USER1)
		mark_as_read(docs=["MSG-1", "MSG-2"])

		unread = frappe.get_all(
			"CRM Notification", {"to_user": USER1, "read": 0}, pluck="notification_type_doc"
		)
		self.assertEqual(unread, ["MSG-3"])

	def test_mention_links_to_its_tab_and_row(self):
		make_notification(USER1, notification_type_doctype="Comment", notification_type_doc="COMMENT-1")
		make_notification(USER1, notification_type_doctype="FCRM Note", notification_type_doc="NOTE-1")

		frappe.set_user(USER1)
		hashes = {n["notification_type_doc"]: n["hash"] for n in get_notifications()}

		self.assertEqual(hashes, {"COMMENT-1": "#comments/COMMENT-1", "NOTE-1": "#notes/NOTE-1"})

	def test_task_reminder_and_assignment_open_the_task(self):
		parent = {"reference_doctype": "CRM Deal", "reference_name": "CRM-DEAL-1"}
		task = {"notification_type_doctype": "CRM Task", "notification_type_doc": "TASK-1"}
		make_notification(USER1, type="Reminder", message="due soon", **parent, **task)
		make_notification(USER1, type="Assignment", message="assigned you", **parent, **task)
		make_notification(USER1, type="Assignment", message="has been removed by Ada", **parent, **task)

		frappe.set_user(USER1)
		opened = sorted((n["document_type"], n["document_name"], n["hash"]) for n in get_notifications())

		self.assertEqual(
			opened,
			[("CRM Deal", "CRM-DEAL-1", ""), ("CRM Task", "TASK-1", ""), ("CRM Task", "TASK-1", "")],
		)


def make_deal(owner, organization):
	deal = frappe.get_doc(
		{
			"doctype": "CRM Deal",
			"organization_name": organization,
			"lead_name": organization,
			"deal_owner": owner,
		}
	)
	deal.flags.ignore_mandatory = True
	return deal.insert(ignore_permissions=True)


def make_email(deal, sender_name):
	email = frappe.get_doc(
		{
			"doctype": "Communication",
			"communication_type": "Communication",
			"sent_or_received": "Received",
			"subject": "Re: Pricing",
			"sender": "asha@example.com",
			"sender_full_name": sender_name,
			"reference_doctype": "CRM Deal",
			"reference_name": deal.name,
		}
	).insert(ignore_permissions=True)
	# a received email alerts the deal's owner; the tests make their own notification
	frappe.db.delete("CRM Notification", {"notification_type_doc": email.name})
	return email


def make_reply_notification(to_user, email, deal, message="Re: Pricing"):
	return make_notification(
		to_user,
		type="Reply",
		from_user=None,
		message=message,
		notification_type_doctype="Communication",
		notification_type_doc=email.name,
		reference_doctype="CRM Deal",
		reference_name=deal.name,
	)


def make_whatsapp_message(deal, profile_name):
	profile = frappe.get_doc(
		{
			"doctype": "WA Profile",
			"profile_name": profile_name,
			"phone_number": frappe.generate_hash(length=10),
		}
	)
	profile.flags.ignore_mandatory = True
	profile.db_insert()
	message = frappe.get_doc(
		{
			"doctype": "WA Message",
			"to": profile.name,
			"message": "Any update?",
			"reference_doctype": "CRM Deal",
			"reference_docname": deal.name,
		}
	)
	message.flags.ignore_mandatory = True
	message.db_insert()
	return message.name
