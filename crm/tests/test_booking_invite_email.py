from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

import frappe

from crm.api import booking_invites
from crm.tests.test_booking_invites import HOST, BookingInviteTestCase, convert, make_deal, make_lead


class TestSharedByEmail(BookingInviteTestCase):
	def setUp(self):
		super().setUp()
		self.invite = self.create_as(HOST)
		self.url = self.invite["url"]

	def test_a_sent_html_email_with_the_link_marks_it_shared_by_email(self):
		html_url = self.url.replace("?invite=", "?utm=crm&amp;invite=")
		send_email(self.lead, f'<p>Pick a time: <a href="{html_url}">book</a></p>')
		self.assertEqual(self.shared(), (1, "Email"))

	def test_a_sent_plain_text_email_with_the_link_marks_it_shared_by_email(self):
		send_email(self.lead, f"Pick a time: {self.url}\nThanks")
		self.assertEqual(self.shared(), (1, "Email"))

	def test_a_received_email_with_the_link_changes_nothing(self):
		send_email(self.lead, f"Here is your link {self.url}", sent_or_received="Received")
		self.assertEqual(self.shared(), (0, ""))

	def test_a_sent_email_on_another_record_ignores_this_link(self):
		other = make_lead(HOST, email="ava.lee@summit.example")
		send_email(other, f"Pick a time: {self.url}")
		self.assertEqual(self.shared(), (0, ""))

	def test_an_email_from_the_converted_deal_marks_the_leads_link(self):
		deal = make_deal(HOST)
		convert(self.lead, deal)
		send_email(deal, f"Pick a time: {self.url}")
		self.assertEqual(self.shared(), (1, "Email"))

	def test_an_email_from_an_unrelated_deal_ignores_the_leads_link(self):
		send_email(make_deal(HOST), f"Pick a time: {self.url}")
		self.assertEqual(self.shared(), (0, ""))

	def test_a_copy_after_the_email_keeps_email(self):
		send_email(self.lead, f"Pick a time: {self.url}")
		self.call_as(HOST, booking_invites.mark_shared, self.invite["name"])
		self.assertEqual(self.shared(), (1, "Email"))

	def test_an_email_after_a_copy_becomes_email(self):
		self.call_as(HOST, booking_invites.mark_shared, self.invite["name"])
		send_email(self.lead, f"Pick a time: {self.url}")
		self.assertEqual(self.shared(), (1, "Email"))

	def test_sharing_and_revoking_tell_the_record_page(self):
		with patch("frappe.publish_realtime") as publish:
			send_email(self.lead, f"Pick a time: {self.url}")
			self.assert_published(publish)
			publish.reset_mock()
			self.call_as(HOST, booking_invites.revoke, self.invite["name"])
			self.assert_published(publish)

	def test_sharing_again_the_same_way_publishes_nothing(self):
		send_email(self.lead, f"Pick a time: {self.url}")
		with patch("frappe.publish_realtime") as publish:
			send_email(self.lead, f"Reminder: {self.url}")
			self.call_as(HOST, booking_invites.mark_shared, self.invite["name"])
			self.assertEqual(invite_updates(publish), [])

	def test_an_email_without_a_link_does_not_look_for_invites(self):
		with patch("crm.api.booking_invites.email.hash_token") as hash_token:
			send_email(self.lead, "Thanks for the call today.")
		hash_token.assert_not_called()

	def shared(self):
		return frappe.db.get_value("CRM Booking Invite", self.invite["name"], ["shared", "shared_by"])

	def assert_published(self, publish):
		calls = invite_updates(publish)
		self.assertEqual(len(calls), 1)
		self.assertEqual(calls[0].args[1], {"doctype": "CRM Lead", "name": self.lead.name})
		self.assertTrue(calls[0].kwargs.get("after_commit"))
		self.assertNotIn(token_of(self.url), str(calls[0]))


def send_email(record, content, sent_or_received="Sent"):
	return frappe.get_doc(
		{
			"doctype": "Communication",
			"communication_type": "Communication",
			"communication_medium": "Email",
			"sent_or_received": sent_or_received,
			"subject": "Booking a call",
			"content": content,
			"sender": HOST,
			"recipients": "noah.kim@summit.example",
			"reference_doctype": record.doctype,
			"reference_name": record.name,
		}
	).insert(ignore_permissions=True)


def invite_updates(publish):
	return [c for c in publish.call_args_list if c.args and c.args[0] == "crm_booking_invite_update"]


def token_of(url):
	return parse_qs(urlparse(url).query)["invite"][0]
