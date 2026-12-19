import frappe
from frappe.core.doctype.communication.email import make
from frappe.exceptions import FrappeTypeError
from frappe.tests import IntegrationTestCase
from frappe.utils import add_days, get_datetime, now_datetime

from crm.api.activity import (
	MAX_UNSUBSCRIBED_CHECK,
	cancel_scheduled_email,
	get_unsubscribed_emails,
	send_scheduled_email_now,
)
from crm.api.activity.email import stamp_send_time
from crm.tests import make_default_outgoing_email_account


class TestCancelScheduledEmail(IntegrationTestCase):
	def setUp(self):
		make_default_outgoing_email_account("_Test Scheduled Send", "scheduled-send@example.com")
		self.lead = frappe.get_doc(
			{"doctype": "CRM Lead", "first_name": "Scheduled", "email": "scheduled@example.com"}
		).insert(ignore_permissions=True)

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def send_now(self, name):
		"""Send without committing: EmailQueue.send() commits, but a muted send returns first"""
		self.addCleanup(setattr, frappe.flags, "mute_emails", frappe.flags.mute_emails)
		frappe.flags.mute_emails = True
		send_scheduled_email_now(name)

	def schedule(self):
		return make(
			doctype="CRM Lead",
			name=self.lead.name,
			subject="Following up",
			content="<p>Hi, following up on our call.</p>",
			recipients="scheduled@example.com",
			cc="cc@example.com",
			send_email=1,
			send_after=add_days(now_datetime(), 1),
		)["name"]

	def test_cancel_deletes_queue_and_returns_draft(self):
		name = self.schedule()
		self.assertEqual(frappe.db.get_value("Communication", name, "delivery_status"), "Scheduled")
		self.assertTrue(frappe.db.exists("Email Queue", {"communication": name}))

		draft = cancel_scheduled_email(name)

		self.assertFalse(frappe.db.exists("Communication", name))
		self.assertFalse(frappe.db.exists("Email Queue", {"communication": name}))
		self.assertEqual(draft["subject"], "Following up")
		self.assertEqual(draft["recipients"], "scheduled@example.com")
		self.assertEqual(draft["cc"], "cc@example.com")
		self.assertIn("following up on our call", draft["content"])

	def test_cancelled_reply_keeps_the_email_it_replies_to(self):
		"""Rescheduling the draft must still thread it on the original email."""
		received = make(
			doctype="CRM Lead",
			name=self.lead.name,
			subject="Your CRM trial",
			content="<p>Can we see a demo?</p>",
			recipients="scheduled@example.com",
			send_email=1,
		)["name"]
		reply = make(
			doctype="CRM Lead",
			name=self.lead.name,
			subject="Re: Your CRM trial",
			content="<p>Sure, tomorrow?</p>",
			recipients="scheduled@example.com",
			send_email=1,
			send_after=add_days(now_datetime(), 1),
			in_reply_to=received,
		)["name"]

		draft = cancel_scheduled_email(reply)

		self.assertEqual(draft["in_reply_to"], received)

	def test_cancel_refuses_once_sending(self):
		name = self.schedule()
		frappe.db.set_value("Email Queue", {"communication": name}, "status", "Sending")

		with self.assertRaises(frappe.ValidationError):
			cancel_scheduled_email(name)
		self.assertTrue(frappe.db.exists("Communication", name))

	def test_cancel_refuses_unscheduled_email(self):
		name = self.schedule()
		frappe.db.set_value("Communication", name, "delivery_status", "Sent")

		with self.assertRaises(frappe.ValidationError):
			cancel_scheduled_email(name)

	def test_only_owner_can_cancel(self):
		name = self.schedule()
		frappe.db.set_value("Communication", name, "owner", "someone-else@example.com")

		with self.assertRaises(frappe.PermissionError):
			cancel_scheduled_email(name)
		self.assertTrue(frappe.db.exists("Communication", name))

	def test_owner_without_email_queue_access_can_cancel(self):
		name = self.schedule()
		queue = frappe.db.get_value("Email Queue", {"communication": name})
		self.assertTrue(frappe.db.exists("Email Queue Recipient", {"parent": queue}))
		user = frappe.get_doc(
			{
				"doctype": "User",
				"email": "scheduled-send-owner@example.com",
				"first_name": "Owner",
				"send_welcome_email": 0,
				"roles": [{"role": "Sales User"}],
			}
		).insert(ignore_permissions=True)
		frappe.db.set_value("Communication", name, "owner", user.name)

		frappe.set_user(user.name)
		draft = cancel_scheduled_email(name)

		self.assertEqual(draft["subject"], "Following up")
		self.assertFalse(frappe.db.exists("Communication", name))
		self.assertFalse(frappe.db.exists("Email Queue", queue))
		self.assertFalse(frappe.db.exists("Email Queue Recipient", {"parent": queue}))

	def test_send_now_clears_schedule(self):
		name = self.schedule()

		self.send_now(name)

		self.assertIsNone(frappe.db.get_value("Communication", name, "send_after"))
		self.assertNotEqual(frappe.db.get_value("Communication", name, "delivery_status"), "Scheduled")
		self.assertIsNone(frappe.db.get_value("Email Queue", {"communication": name}, "send_after"))

	def test_send_now_dates_email_by_send_time(self):
		name = self.schedule()
		frappe.db.set_value("Communication", name, "communication_date", "2026-01-01 10:00:00")

		self.send_now(name)

		self.assertGreater(
			frappe.db.get_value("Communication", name, "communication_date"),
			get_datetime("2026-01-01 10:00:00"),
		)

	def test_scheduled_email_dated_when_sent(self):
		name = self.schedule()
		written = frappe.db.get_value("Communication", name, "communication_date")
		doc = frappe.get_doc("Communication", name)
		doc.delivery_status = "Sent"
		doc.send_after = add_days(written, -1)
		doc.communication_date = add_days(written, -2)

		stamp_send_time(doc)

		self.assertGreaterEqual(frappe.db.get_value("Communication", name, "communication_date"), written)

	def test_send_now_refuses_once_sending(self):
		name = self.schedule()
		frappe.db.set_value("Email Queue", {"communication": name}, "status", "Sending")

		with self.assertRaises(frappe.ValidationError):
			send_scheduled_email_now(name)


class TestUnsubscribedEmails(IntegrationTestCase):
	def setUp(self):
		frappe.set_user("Administrator")
		self.lead = create_lead("Unsubscribed")
		self.record, self.everything, self.other, self.ok = (
			f"{who}-{frappe.generate_hash(length=6)}@example.com" for who in ("record", "all", "other", "ok")
		)
		unsubscribe(self.record, "CRM Lead", self.lead.name)
		unsubscribe(self.everything, global_unsubscribe=1)
		unsubscribe(self.other, "CRM Lead", create_lead("Other").name)

	def tearDown(self):
		frappe.set_user("Administrator")

	def test_names_the_addresses_that_opted_out_of_the_record(self):
		emails = [self.record, self.everything, self.other, self.ok]
		found = get_unsubscribed_emails(emails, "CRM Lead", self.lead.name)
		self.assertEqual(sorted(found), sorted([self.record, self.everything]))

	def test_no_addresses_gives_none(self):
		self.assertEqual(get_unsubscribed_emails([], "CRM Lead", self.lead.name), [])

	def test_is_a_read_that_takes_post_for_its_list(self):
		methods = frappe.allowed_http_methods_for_whitelisted_func[get_unsubscribed_emails]
		self.assertLessEqual({"GET", "POST"}, set(methods))
		self.assertTrue(get_unsubscribed_emails.read_only)

	def test_needs_read_permission_on_the_record(self):
		user = frappe.get_doc(
			{
				"doctype": "User",
				"email": f"unsubscribed-reader-{frappe.generate_hash(length=6)}@example.com",
				"first_name": "Reader",
				"send_welcome_email": 0,
				"roles": [{"role": "Sales User"}],
			}
		).insert(ignore_permissions=True)
		frappe.set_user(user.name)
		with self.assertRaises(frappe.PermissionError):
			get_unsubscribed_emails([self.record], "CRM Lead", self.lead.name)

	def test_users_without_a_sales_role_cannot_check_addresses(self):
		for user_type, roles in (("Website User", []), ("System User", [{"role": "Desk User"}])):
			user = make_user(user_type, roles)
			frappe.set_user(user.name)
			contact = frappe.get_doc(
				{"doctype": "Contact", "first_name": "Own", "email_ids": [{"email_id": self.everything}]}
			).insert()
			with self.assertRaises(frappe.PermissionError):
				get_unsubscribed_emails([self.everything], "Contact", contact.name)
			frappe.set_user("Administrator")

	def test_sales_user_checks_addresses_on_their_lead(self):
		user = make_user("System User", [{"role": "Sales User"}])
		frappe.db.set_value("CRM Lead", self.lead.name, "lead_owner", user.name)
		frappe.set_user(user.name)
		emails = [self.record, self.everything, self.ok]
		self.assertEqual(
			sorted(get_unsubscribed_emails(emails, "CRM Lead", self.lead.name)),
			sorted([self.record, self.everything]),
		)

	def test_only_doctypes_that_open_in_crm(self):
		with self.assertRaises(frappe.DoesNotExistError):
			get_unsubscribed_emails([self.everything], "System Settings", "System Settings")

	def test_checks_at_most_200_addresses(self):
		emails = [f"{index}@example.com" for index in range(MAX_UNSUBSCRIBED_CHECK)]
		self.assertEqual(get_unsubscribed_emails(emails, "CRM Lead", self.lead.name), [])
		with self.assertRaises(frappe.ValidationError):
			get_unsubscribed_emails([*emails, self.record], "CRM Lead", self.lead.name)

	def test_takes_only_text_addresses(self):
		# keyword arguments, as a request passes them, are what Frappe checks against the type hints
		for item in (1, {"email": self.record}, None):
			with self.assertRaises(FrappeTypeError):
				get_unsubscribed_emails(emails=[self.record, item], doctype="CRM Lead", name=self.lead.name)


def make_user(user_type, roles):
	return frappe.get_doc(
		{
			"doctype": "User",
			"email": f"unsubscribed-{frappe.generate_hash(length=6)}@example.com",
			"first_name": "Checker",
			"user_type": user_type,
			"send_welcome_email": 0,
			"roles": roles,
		}
	).insert(ignore_permissions=True)


def create_lead(first_name):
	return frappe.get_doc({"doctype": "CRM Lead", "first_name": first_name}).insert(ignore_permissions=True)


def unsubscribe(email, reference_doctype=None, reference_name=None, global_unsubscribe=0):
	frappe.get_doc(
		{
			"doctype": "Email Unsubscribe",
			"email": email,
			"reference_doctype": reference_doctype,
			"reference_name": reference_name,
			"global_unsubscribe": global_unsubscribe,
		}
	).insert(ignore_permissions=True)
