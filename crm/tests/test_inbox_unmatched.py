from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import add_days, now_datetime

from crm.api.inbox import discard, get_counts, get_item, get_items, get_sender_messages, link
from crm.api.inbox.unmatched.rows import add, delete_expired, rebuild
from crm.api.inbox.unmatched.senders import from_email
from crm.api.whatsapp_conversation import holder
from crm.extends.file import can_read_email_record
from crm.patches.v1_0.backfill_unmatched_inbox_items import execute as backfill
from crm.tests import requires_whatsapp
from crm.tests.test_home import AGENT, MANAGER, make_user
from crm.tests.test_inbox import ITEM
from crm.tests.test_interactions import make_deal, make_lead, make_whatsapp_recipient

OUTSIDER = "unmatched.outsider@example.com"
SENDER = "ana.silva@acme.example"
NUMBER = "+15550009999"


def make_email_account(*users) -> str:
	account = frappe.get_doc(
		{
			"doctype": "Email Account",
			"email_account_name": f"_Test Unmatched {frappe.generate_hash(length=5)}",
			"email_id": f"sales-{frappe.generate_hash(length=5)}@example.com",
			"enable_incoming": 0,
			"enable_outgoing": 0,
		}
	).insert(ignore_permissions=True)
	for user in users:
		user = frappe.get_doc("User", user)
		user.append("user_emails", {"email_account": account.name})
		user.save(ignore_permissions=True)
	return account.name


def receive_email(account, sender=SENDER, minutes=0, is_auto_submitted=False, from_email=None, **values):
	email = frappe.get_doc(
		{
			"doctype": "Communication",
			"communication_type": "Communication",
			"communication_medium": "Email",
			"sent_or_received": "Received",
			"communication_date": frappe.utils.add_to_date(now_datetime(), minutes=minutes - 60),
			"subject": "Pricing question",
			"content": "Hello",
			"sender": sender,
			"sender_full_name": "Ana Silva",
			"email_account": account,
			**values,
		}
	)
	email.flags.is_auto_submitted = is_auto_submitted
	if from_email:
		email.flags.from_email = from_email
	return email.insert(ignore_permissions=True)


def miss_call(receiver=None, number=NUMBER, status="No Answer"):
	return frappe.get_doc(
		{
			"doctype": "CRM Call Log",
			"type": "Incoming",
			"status": status,
			"from": number,
			"to": "+15550000002",
			"receiver": receiver,
			"telephony_medium": "Manual",
		}
	).insert(ignore_permissions=True)


def receive_whatsapp(reaction=None, **recipient):
	message = frappe.get_doc(
		{
			"doctype": "WA Message",
			"direction": "Incoming",
			"status": "Sent",
			"message": "Hi, is this still available?",
			"reaction": reaction,
			**(recipient or make_whatsapp_recipient()),
		}
	)
	message.flags.ignore_permissions = True
	with patch.object(type(message), "_send"):
		message.submit()
	return message


def rows(**filters) -> list:
	return frappe.get_all(
		ITEM,
		filters={"reference_name": ("is", "not set"), **filters},
		fields=["name", "user", "sender", "sender_name", "last_channel", "is_discarded", "is_read"],
		order_by="user",
	)


class UnmatchedTestCase(IntegrationTestCase):
	def setUp(self):
		make_user(AGENT, "Sales User")
		make_user(MANAGER, "Sales User", "Sales Manager")
		make_user(OUTSIDER, "Website Manager")
		frappe.db.set_single_value("FCRM Settings", "enable_sales_hierarchy", 0)
		frappe.db.delete(ITEM)
		self.account = make_email_account(AGENT, MANAGER, OUTSIDER)
		self.addCleanup(frappe.set_user, "Administrator")

	def row(self, user=AGENT, sender=SENDER):
		return rows(user=user, sender=sender)[0].name


class TestUnmatchedRows(UnmatchedTestCase):
	def test_an_email_on_no_record_goes_to_each_crm_user_of_its_account(self):
		receive_email(self.account)
		found = rows()
		self.assertEqual([row.user for row in found], sorted([AGENT, MANAGER]))
		self.assertEqual(
			{(row.sender, row.sender_name, row.last_channel) for row in found},
			{(SENDER, "Ana Silva", "Email")},
		)

	def test_a_shared_account_no_crm_user_is_on_goes_to_the_sales_managers(self):
		receive_email(make_email_account(OUTSIDER))
		found = [row.user for row in rows()]
		self.assertIn(MANAGER, found)
		self.assertNotIn(AGENT, found)
		self.assertNotIn(OUTSIDER, found)

	def test_machine_mail_and_our_own_users_mail_are_left_out(self):
		receive_email(self.account, is_auto_submitted=True)
		receive_email(self.account, sender="no-reply@acme.example")
		receive_email(self.account, sender="mailer-daemon@acme.example")
		receive_email(self.account, sender=AGENT)
		receive_email(self.account, reference_doctype="CRM Lead", reference_name=make_lead())
		self.assertEqual(rows(), [])

	def test_one_row_per_sender_and_user_newest_message_on_top(self):
		receive_email(self.account, minutes=0)
		second = receive_email(self.account, sender=SENDER.upper(), minutes=5)
		receive_email(self.account, minutes=1)
		found = rows(user=AGENT)
		self.assertEqual(len(found), 1)
		self.assertEqual(frappe.db.get_value(ITEM, found[0].name, "last_source_name"), second.name)

	def test_a_missed_call_goes_to_its_receiver_else_the_managers(self):
		miss_call(receiver=AGENT)
		self.assertEqual([row.user for row in rows()], [AGENT])
		miss_call(number="+15550007777")
		self.assertIn(MANAGER, [row.user for row in rows(sender="+15550007777")])
		self.assertNotIn(AGENT, [row.user for row in rows(sender="+15550007777")])

	def test_an_answered_call_is_left_out(self):
		miss_call(receiver=AGENT, status="Completed")
		self.assertEqual(rows(), [])

	@requires_whatsapp
	def test_whatsapp_goes_to_managers_only_and_merges_with_calls_from_the_number(self):
		miss_call(receiver=MANAGER)
		receive_whatsapp()
		found = rows(sender=NUMBER)
		self.assertNotIn(AGENT, [row.user for row in found])
		manager_row = rows(user=MANAGER, sender=NUMBER)
		self.assertEqual(len(manager_row), 1)
		self.assertEqual(manager_row[0].last_channel, "WhatsApp")

	@requires_whatsapp
	def test_a_removed_reaction_is_not_a_message(self):
		# removing a reaction stores an empty one; only a message stores none
		receive_whatsapp(reaction="")
		self.assertEqual(rows(sender=NUMBER), [])
		backfill()
		self.assertEqual(rows(sender=NUMBER), [])

	def test_a_call_linked_later_leaves_unmatched(self):
		call = miss_call(receiver=AGENT)
		call.link_with_reference_doc("CRM Lead", make_lead())
		call.save(ignore_permissions=True)
		self.assertEqual(rows(), [])

	def test_rows_expire_after_30_days(self):
		receive_email(self.account)
		frappe.db.set_value(ITEM, self.row(), "last_message_at", add_days(now_datetime(), -31))
		frappe.set_user(AGENT)
		self.assertEqual(get_items(folder="Unmatched"), [])
		frappe.set_user("Administrator")
		delete_expired()
		self.assertEqual(rows(user=AGENT), [])
		self.assertEqual(len(rows(user=MANAGER)), 1)

	def test_the_same_message_twice_keeps_one_row(self):
		email = receive_email(self.account)
		add(from_email(email))
		self.assertEqual(len(rows(user=AGENT)), 1)

	def test_a_late_synced_older_email_does_not_reopen_a_discarded_row(self):
		receive_email(self.account, minutes=5)
		frappe.set_user(AGENT)
		discard([self.row()])
		frappe.set_user("Administrator")
		receive_email(self.account, minutes=0)
		self.assertEqual(rows(user=AGENT)[0].is_discarded, 1)

	def test_rebuild_gives_no_row_to_whom_never_had_one(self):
		receive_email(self.account, is_auto_submitted=True)
		rebuild(SENDER)
		self.assertEqual(rows(), [])

	def test_an_email_put_on_a_record_later_leaves_unmatched(self):
		email = receive_email(self.account)
		email.reference_doctype, email.reference_name = "CRM Lead", make_lead()
		email.save(ignore_permissions=True)
		self.assertEqual(rows(), [])

	def test_account_users_may_open_the_files_of_its_unmatched_email(self):
		other_account = make_email_account(MANAGER)
		email = receive_email(self.account)
		hidden = receive_email(other_account)
		frappe.set_user(AGENT)
		self.assertTrue(can_read_email_record(email.name))
		self.assertFalse(can_read_email_record(hidden.name))

	def test_backfill_adds_the_last_14_days(self):
		receive_email(self.account)
		frappe.db.delete(ITEM)
		backfill()
		self.assertEqual([row.user for row in rows(sender=SENDER)], sorted([AGENT, MANAGER]))


class TestUnmatchedApi(UnmatchedTestCase):
	def test_folder_lists_own_rows_with_sender_and_the_count(self):
		receive_email(self.account)
		frappe.set_user(AGENT)
		found = get_items(folder="Unmatched")
		self.assertEqual(
			[(row["sender"], row["sender_name"], row["user"]) for row in found],
			[(SENDER, "Ana Silva", AGENT)],
		)
		self.assertEqual(get_counts()["unmatched"], 1)
		self.assertEqual(get_items(), [])

	def test_discard_hides_for_one_user_until_a_new_message(self):
		receive_email(self.account)
		frappe.set_user(AGENT)
		discard([self.row()])
		self.assertEqual(get_items(folder="Unmatched"), [])
		frappe.set_user(MANAGER)
		self.assertEqual(len(get_items(folder="Unmatched")), 1)
		frappe.set_user("Administrator")
		receive_email(self.account, minutes=5)
		frappe.set_user(AGENT)
		self.assertEqual(len(get_items(folder="Unmatched")), 1)

	def test_link_moves_the_senders_messages_and_removes_the_row_for_everyone(self):
		emails = [receive_email(self.account, minutes=minutes).name for minutes in (0, 5)]
		lead = make_lead()
		frappe.set_user(MANAGER)
		result = link([self.row(MANAGER)], "CRM Lead", lead)
		frappe.set_user("Administrator")
		self.assertEqual(result, {"moved": 2, "added_to_record": 1})
		for email in emails:
			self.assertEqual(frappe.db.get_value("Communication", email, "reference_name"), lead)
		self.assertEqual(rows(), [])
		self.assertEqual(frappe.db.get_value("CRM Lead", lead, "email"), SENDER)
		matched = frappe.get_all(ITEM, filters={"reference_name": lead}, pluck="last_source_name")
		self.assertEqual(set(matched), {emails[1]})

	def test_link_without_adding_the_address(self):
		receive_email(self.account)
		lead = make_lead()
		frappe.set_user(MANAGER)
		link([self.row(MANAGER)], "CRM Lead", lead, add_to_record=False)
		self.assertFalse(frappe.db.get_value("CRM Lead", lead, "email"))

	@requires_whatsapp
	def test_link_puts_the_whatsapp_chat_on_the_record_so_replies_follow(self):
		message = receive_whatsapp()
		lead = make_lead()
		frappe.set_user(MANAGER)
		link([self.row(MANAGER, sender=NUMBER)], "CRM Lead", lead, add_to_record=False)
		frappe.set_user("Administrator")
		self.assertEqual(holder(message.to), ("CRM Lead", lead))
		reply = receive_whatsapp(whatsapp_account=message.whatsapp_account, to=message.to)
		self.assertEqual(reply.reference_docname, lead)

	def test_link_adds_a_number_to_the_deals_primary_contact(self):
		miss_call(receiver=MANAGER)
		deal = make_deal(make_lead())
		contact = frappe.get_doc({"doctype": "Contact", "first_name": "Ana"}).insert(ignore_permissions=True)
		deal = frappe.get_doc("CRM Deal", deal)
		deal.append("contacts", {"contact": contact.name, "is_primary": 1})
		deal.save(ignore_permissions=True)
		deal = deal.name
		frappe.set_user(MANAGER)
		link([self.row(MANAGER, sender=NUMBER)], "CRM Deal", deal)
		frappe.set_user("Administrator")
		self.assertIn(NUMBER, [row.phone for row in frappe.get_doc("Contact", contact.name).phone_nos])
		self.assertEqual(rows(), [])

	def test_link_leaves_mail_from_accounts_the_user_cannot_see(self):
		other_account = make_email_account(AGENT)
		receive_email(self.account)
		hidden = receive_email(other_account, minutes=5)
		frappe.set_user(MANAGER)
		link([self.row(MANAGER)], "CRM Lead", make_lead())
		frappe.set_user("Administrator")
		self.assertFalse(frappe.db.get_value("Communication", hidden.name, "reference_name"))
		self.assertEqual([row.user for row in rows()], [AGENT])

	def test_sender_messages_follow_the_users_accounts(self):
		other_account = make_email_account(MANAGER)
		receive_email(self.account)
		receive_email(other_account, minutes=5)
		frappe.set_user(AGENT)
		found = get_sender_messages(self.row(), "Email")
		self.assertEqual(len(found), 1)
		self.assertEqual(found[0]["type"], "email")
		self.assertEqual(set(found[0]), {"type", "key", "timestamp", "author", "data"})
		self.assertEqual(get_sender_messages(self.row(), "Call"), [])

	def test_sender_email_attachments_carry_name_and_size(self):
		email = receive_email(self.account)
		frappe.get_doc(
			doctype="File",
			file_name="quote.txt",
			content=b"hello",
			attached_to_doctype="Communication",
			attached_to_name=email.name,
		).insert(ignore_permissions=True)
		frappe.set_user(AGENT)
		attachment = get_sender_messages(self.row(), "Email")[0]["data"]["attachments"][0]
		self.assertEqual(attachment["file_name"], "quote.txt")
		# Frappe passes file_size on from frappe/frappe#49821; older Frappe drops it
		self.assertEqual(attachment.get("file_size", 5), 5)

	def test_an_email_sender_has_no_calls_or_whatsapp(self):
		receive_email(self.account)
		miss_call(receiver=MANAGER)
		frappe.set_user(MANAGER)
		self.assertEqual(get_sender_messages(self.row(MANAGER), "Call"), [])
		self.assertEqual(get_sender_messages(self.row(MANAGER), "WhatsApp"), [])
		self.assertEqual(get_sender_messages(self.row(MANAGER, sender=NUMBER), "Email"), [])

	def test_sender_messages_of_a_call(self):
		miss_call(receiver=AGENT)
		frappe.set_user(AGENT)
		found = get_sender_messages(self.row(sender=NUMBER), "Call")
		self.assertEqual([row["type"] for row in found], ["call"])

	def test_get_item_gives_the_own_row_with_its_sender(self):
		receive_email(self.account)
		frappe.set_user(AGENT)
		row = get_item(self.row())
		self.assertEqual((row["sender"], row["sender_name"], row["user"]), (SENDER, "Ana Silva", AGENT))
		with self.assertRaises(frappe.DoesNotExistError):
			get_item(self.row(MANAGER))

	def test_only_own_rows(self):
		receive_email(self.account)
		frappe.set_user(AGENT)
		with self.assertRaises(frappe.PermissionError):
			discard([self.row(MANAGER)])
		with self.assertRaises(frappe.PermissionError):
			get_sender_messages(self.row(MANAGER), "Email")
		with self.assertRaises(frappe.ValidationError):
			discard([])
