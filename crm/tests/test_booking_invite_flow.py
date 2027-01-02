from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import add_to_date, now_datetime

from crm.api.booking import book, cancel_booking, get_slots, reschedule_booking, to_iso, to_system
from crm.api.booking_invites import revoke
from crm.api.booking_invites.invites import InviteLinkError, create_invite, find_invite, invite_state
from crm.tests import make_default_outgoing_email_account
from crm.tests.test_booking import next_monday
from crm.tests.test_booking_invites import assign, make_deal, make_lead, make_user

HOST = "invite-host@example.com"
PEER = "invite-peer@example.com"
TEAMMATE = "invite-teammate@example.com"
NOAH = "noah.kim@summit.example"


class TestBookingWithInvite(IntegrationTestCase):
	def setUp(self):
		frappe.set_user("Administrator")
		make_default_outgoing_email_account("_Test Booking", "booking@example.com")
		for user in (HOST, PEER, TEAMMATE):
			make_user(user, "Sales User")
		self.monday = next_monday()
		self.page = self.make_page([HOST, PEER])
		self.lead = make_lead(HOST)
		self.invite, self.token = self.make_invite(self.lead)

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def make_page(self, hosts, **kw):
		return frappe.get_doc(
			{
				"doctype": "CRM Booking Page",
				"title": "Product demo",
				"route": frappe.generate_hash(length=8).lower(),
				"duration": 30,
				"timezone": "UTC",
				"min_notice": 0,
				"max_days_ahead": 30,
				"location_type": "Phone call",
				"hosts": [{"user": h} for h in hosts],
				"availability": [{"workday": "Monday", "start_time": "09:00:00", "end_time": "12:00:00"}],
				**kw,
			}
		).insert(ignore_permissions=True)

	def make_invite(self, record, page=None):
		return self.make_invite_as(HOST, record, page)

	def make_invite_as(self, user, record, page=None):
		frappe.set_user(user)
		try:
			made = create_invite(record.doctype, record.name, (page or self.page).name)
		finally:
			frappe.set_user("Administrator")
		return made["name"], parse_qs(urlparse(made["url"]).query)["invite"][0]

	def at(self, hour, minute=0):
		return self.monday.replace(hour=hour, minute=minute)

	def book_with_invite(self, hour=9, token=None, page=None, values=None):
		frappe.set_user("Guest")
		try:
			return book(
				(page or self.page).route,
				to_iso(self.at(hour)),
				values={
					"first_name": "Vera",
					"last_name": "Visitor",
					"email": "vera@example.com",
					**(values or {}),
				},
				timezone="Europe/Paris",
				invite=token or self.token,
			)
		finally:
			frappe.set_user("Administrator")

	def book_publicly(self, hour, email):
		frappe.set_user("Guest")
		try:
			return book(self.page.route, to_iso(self.at(hour)), values={"first_name": "Pat", "email": email})
		finally:
			frappe.set_user("Administrator")

	def slots(self, invite=None):
		frappe.set_user("Guest")
		try:
			return get_slots(self.page.route, to_iso(self.monday), to_iso(self.at(23)), invite=invite)
		finally:
			frappe.set_user("Administrator")

	def booking_of(self, result):
		return frappe.get_doc("CRM Booking", {"token": result["token"]})

	def invite_row(self):
		return frappe.db.get_value("CRM Booking Invite", self.invite, ["status", "booking"], as_dict=True)

	def test_the_reused_link_books_and_the_next_one_is_new(self):
		name, token = self.make_invite(self.lead)
		self.assertEqual((name, token), (self.invite, self.token))

		booking = self.booking_of(self.book_with_invite(token=token))

		self.assertEqual(booking.reference_docname, self.lead.name)
		self.assertNotEqual(self.make_invite(self.lead)[1], token)

	def test_books_onto_its_record_with_its_host_whoever_the_guest_claims_to_be(self):
		self.book_publicly(11, "first@example.com")  # round robin would now pick PEER
		other = make_lead(PEER, email="vera@example.com")

		booking = self.booking_of(self.book_with_invite())

		self.assertEqual(
			(booking.host, booking.reference_doctype, booking.reference_docname),
			(HOST, "CRM Lead", self.lead.name),
		)
		self.assertEqual((booking.guest_name, booking.guest_email), ("Noah Kim", NOAH))
		self.assertFalse(frappe.db.exists("CRM Booking", {"reference_docname": other.name}))
		event = frappe.get_doc("Event", booking.event)
		self.assertEqual((event.reference_doctype, event.reference_docname), ("CRM Lead", self.lead.name))
		self.assertEqual(event.event_participants[0].email, NOAH)

	def test_values_naming_a_record_are_ignored(self):
		other = make_lead(PEER, email="other@example.com")
		deal = make_deal(PEER)
		booking = self.booking_of(
			self.book_with_invite(
				values={
					"reference_doctype": "CRM Deal",
					"reference_docname": deal.name,
					"lead": other.name,
					"deal": deal.name,
				}
			)
		)
		self.assertEqual((booking.reference_doctype, booking.reference_docname), ("CRM Lead", self.lead.name))

	def test_the_pages_other_questions_are_still_asked(self):
		form = frappe.get_doc("Web Form", self.page.web_form)
		form.append(
			"web_form_fields",
			{"fieldname": "organization", "fieldtype": "Data", "label": "Company", "reqd": 1},
		)
		form.save(ignore_permissions=True)

		with self.assertRaises(frappe.ValidationError):
			self.book_with_invite()
		booking = self.booking_of(self.book_with_invite(values={"organization": "Summit"}))
		self.assertEqual(frappe.parse_json(booking.answers), {"Company": "Summit"})

	def test_a_name_the_record_lacks_does_not_block_a_required_name_field(self):
		form = frappe.get_doc("Web Form", self.page.web_form)
		last_name = next((f for f in form.web_form_fields if f.fieldname == "last_name"), None)
		if not last_name:
			last_name = form.append(
				"web_form_fields", {"fieldname": "last_name", "fieldtype": "Data", "label": "Last name"}
			)
		last_name.reqd = 1
		form.save(ignore_permissions=True)
		frappe.db.set_value("CRM Lead", self.lead.name, "last_name", "")

		booking = self.booking_of(self.book_with_invite())
		self.assertEqual(booking.guest_name, "Noah")

	def test_no_lead_is_made_even_when_the_page_creates_leads(self):
		self.assertTrue(self.page.create_lead)
		leads = frappe.db.count("CRM Lead")
		self.book_with_invite()
		self.assertEqual(frappe.db.count("CRM Lead"), leads)

	def test_a_lead_page_link_sent_from_a_deal_books_onto_the_deal(self):
		deal = make_deal(HOST)
		frappe.db.set_value("CRM Deal", deal.name, {"first_name": "Noah", "last_name": "Kim"})
		_, token = self.make_invite(deal)

		booking = self.booking_of(self.book_with_invite(token=token))

		self.assertEqual((booking.reference_doctype, booking.reference_docname), ("CRM Deal", deal.name))
		self.assertEqual((booking.guest_name, booking.guest_email), ("Noah Kim", NOAH))

	def test_a_lead_converted_after_sending_books_onto_its_deal(self):
		deal = make_deal(HOST)
		frappe.db.set_value("CRM Deal", deal.name, "lead", self.lead.name)
		frappe.db.set_value("CRM Lead", self.lead.name, "converted", 1)

		booking = self.booking_of(self.book_with_invite())

		self.assertEqual((booking.reference_doctype, booking.reference_docname), ("CRM Deal", deal.name))
		event = frappe.get_doc("Event", booking.event)
		self.assertEqual(event.reference_docname, deal.name)

	def test_a_deal_pointed_at_a_converted_lead_by_hand_does_not_take_its_booking(self):
		deal = make_deal(HOST)
		frappe.db.set_value("CRM Deal", deal.name, "lead", self.lead.name)
		frappe.db.set_value("CRM Lead", self.lead.name, "converted", 1)
		make_deal(PEER).db_set("lead", self.lead.name)

		booking = self.booking_of(self.book_with_invite())

		self.assertEqual((booking.reference_doctype, booking.reference_docname), ("CRM Lead", self.lead.name))

	def test_other_assignees_join_the_meeting_and_the_host_is_not_added(self):
		assign(self.lead, PEER)
		assign(self.lead, TEAMMATE)

		event = frappe.get_doc("Event", self.booking_of(self.book_with_invite()).event)

		participants = [(p.email, p.reference_doctype, p.reference_docname) for p in event.event_participants]
		self.assertEqual(participants[0][0], NOAH)
		self.assertEqual(
			sorted(participants[1:]),
			[(PEER, "CRM Lead", self.lead.name), (TEAMMATE, "CRM Lead", self.lead.name)],
		)
		self.assertNotIn(HOST, [p[0] for p in participants])

	def test_public_bookings_add_no_assignees(self):
		lead = make_lead(HOST, email="pat@example.com")
		assign(lead, PEER)
		event = frappe.get_doc("Event", self.booking_of(self.book_publicly(10, "pat@example.com")).event)
		self.assertEqual([p.email for p in event.event_participants], ["pat@example.com"])

	def test_the_invite_becomes_booked_with_its_booking(self):
		booking = self.booking_of(self.book_with_invite())
		self.assertEqual(self.invite_row(), {"status": "Booked", "booking": booking.name})

	def test_the_response_matches_a_public_booking_and_never_holds_the_invite_token(self):
		invite_result = self.book_with_invite()
		public_result = self.book_publicly(10, "pat@example.com")
		self.assertEqual(set(invite_result), set(public_result))
		self.assertNotIn(self.token, frappe.as_json(invite_result))

	def test_every_dead_link_fails_the_same_way(self):
		other_page = self.make_page([HOST])
		cases = {
			"unknown": lambda: "not-a-token",
			"expired": lambda: self.set_invite(expires_on=add_to_date(now_datetime(), days=-1)),
			"revoked": lambda: self.set_invite(status="Revoked"),
			"used": lambda: self.set_invite(status="Booked"),
			"wrong route": lambda: other_page,
			"host removed": lambda: frappe.db.delete(
				"CRM Booking Page Host", {"parent": self.page.name, "user": HOST}
			),
			"host disabled": lambda: frappe.db.set_value("User", HOST, "enabled", 0),
			"page disabled": lambda: self.page.db_set("enabled", 0),
			"record deleted": lambda: frappe.db.delete("CRM Lead", self.lead.name),
		}
		messages = set()
		for case, break_it in cases.items():
			with self.subTest(case):
				frappe.db.savepoint("dead_link")
				broken = break_it()
				token = broken if isinstance(broken, str) else self.token
				page = broken if case == "wrong route" else None
				with self.assertRaises(InviteLinkError) as caught:
					self.book_with_invite(token=token, page=page)
				messages.add(str(caught.exception))
				frappe.db.rollback(save_point="dead_link")
		self.assertEqual(messages, {"This link no longer works."})
		self.assertFalse(frappe.db.exists("CRM Booking", {"reference_docname": self.lead.name}))

	def test_a_link_books_only_once(self):
		self.book_with_invite(9)
		with self.assertRaises(InviteLinkError):
			self.book_with_invite(10)
		self.assertEqual(frappe.db.count("CRM Booking", {"reference_docname": self.lead.name}), 1)

	def test_the_guest_cancelling_reopens_the_link(self):
		result = self.book_with_invite()
		frappe.set_user("Guest")
		cancel_booking(result["token"])
		frappe.set_user("Administrator")
		self.assertEqual(self.invite_row(), {"status": "Open", "booking": None})
		self.book_with_invite(10)

	def test_revoking_after_a_cancel_cuts_off_the_reopened_link_too(self):
		result = self.book_with_invite()
		assign(self.lead, PEER)
		peers_link, _ = self.make_invite_as(PEER, self.lead)
		second, _ = self.make_invite(self.lead)
		frappe.set_user("Guest")
		cancel_booking(result["token"])
		frappe.set_user(HOST)
		revoke(second)
		fresh = create_invite(self.lead.doctype, self.lead.name, self.page.name)
		frappe.set_user("Administrator")
		statuses = [
			frappe.db.get_value("CRM Booking Invite", name, "status")
			for name in (self.invite, second, peers_link)
		]
		self.assertEqual(statuses, ["Revoked", "Revoked", "Open"])
		self.assertNotIn(fresh["name"], (self.invite, second))
		with self.assertRaises(InviteLinkError):
			self.book_with_invite(10)

	def test_a_reopened_link_past_its_expiry_reads_expired(self):
		result = self.book_with_invite()
		self.set_invite(expires_on=add_to_date(now_datetime(), days=-1))
		frappe.set_user("Guest")
		cancel_booking(result["token"])
		frappe.set_user("Administrator")
		self.assertEqual(invite_state(find_invite(self.token), self.page.route), "expired")

	def test_the_host_cancelling_the_event_reopens_the_link(self):
		event = frappe.get_doc("Event", self.booking_of(self.book_with_invite()).event)
		event.status = "Cancelled"
		event.save(ignore_permissions=True)
		self.assertEqual(self.invite_row(), {"status": "Open", "booking": None})

	def test_rescheduling_keeps_the_link_booked(self):
		result = self.book_with_invite()
		frappe.set_user("Guest")
		reschedule_booking(result["token"], to_iso(self.at(11)))
		frappe.set_user("Administrator")
		self.assertEqual(self.invite_row(), {"status": "Booked", "booking": self.booking_of(result).name})

	def test_cancelling_a_public_booking_touches_no_invite(self):
		result = self.book_publicly(10, "pat@example.com")
		frappe.set_user("Guest")
		cancel_booking(result["token"])
		frappe.set_user("Administrator")
		self.assertEqual(self.invite_row(), {"status": "Open", "booking": None})

	def test_booking_and_reopening_tell_the_record_page(self):
		with patch("frappe.publish_realtime") as publish:
			result = self.book_with_invite()
			self.assert_published(publish)
			publish.reset_mock()
			frappe.set_user("Guest")
			cancel_booking(result["token"])
			frappe.set_user("Administrator")
			self.assert_published(publish)

	def test_a_converted_leads_link_also_tells_its_deal_page(self):
		deal = make_deal(HOST)
		frappe.db.set_value("CRM Deal", deal.name, "lead", self.lead.name)
		frappe.db.set_value("CRM Lead", self.lead.name, "converted", 1)
		with patch("frappe.publish_realtime") as publish:
			self.book_with_invite()
		rooms = {
			(c.kwargs["doctype"], c.kwargs["docname"]): c.args[1]
			for c in publish.call_args_list
			if c.args[0] == "crm_booking_invite_update"
		}
		self.assertEqual(
			rooms,
			{
				("CRM Lead", self.lead.name): {"doctype": "CRM Lead", "name": self.lead.name},
				("CRM Deal", deal.name): {"doctype": "CRM Deal", "name": deal.name},
			},
		)

	def test_a_meeting_booked_from_a_link_says_so_with_its_guest_and_page(self):
		from crm.api.activity import get_event

		booked = self.booking_of(self.book_with_invite()).event
		public = self.booking_of(self.book_publicly(10, "pat@example.com")).event
		frappe.set_user(HOST)
		try:
			row = get_event(booked)
			self.assertTrue(row["from_invite"])
			self.assertEqual(
				(row["booking_details"]["name"], row["booking_details"]["page_title"]),
				("Noah Kim", "Product demo"),
			)
		finally:
			frappe.set_user("Administrator")
		self.assertFalse(get_event(public)["from_invite"])

	def test_a_cancelled_link_booking_is_no_longer_from_the_link(self):
		from crm.api.activity import get_event

		result = self.book_with_invite()
		frappe.set_user("Guest")
		cancel_booking(result["token"])
		frappe.set_user(HOST)
		try:
			self.assertFalse(get_event(self.booking_of(result).event)["from_invite"])
		finally:
			frappe.set_user("Administrator")

	def assert_published(self, publish):
		calls = [c for c in publish.call_args_list if c.args[0] == "crm_booking_invite_update"]
		self.assertEqual(len(calls), 1)
		self.assertEqual(calls[0].args[1], {"doctype": "CRM Lead", "name": self.lead.name})
		self.assertTrue(calls[0].kwargs.get("after_commit"))
		self.assertNotIn(self.token, str(calls[0]))

	def test_slots_with_a_link_are_the_hosts_only(self):
		busy = frappe.get_doc(
			{
				"doctype": "Event",
				"subject": "Busy",
				"event_type": "Private",
				"starts_on": to_system(self.at(9)),
				"ends_on": to_system(self.at(9, 30)),
			}
		).insert(ignore_permissions=True)
		busy.db_set("owner", HOST)

		self.assertIn(to_iso(self.at(9)), self.slots())
		with_link = self.slots(self.token)
		self.assertNotIn(to_iso(self.at(9)), with_link)
		self.assertIn(to_iso(self.at(9, 30)), with_link)

	def test_slots_with_a_dead_link_fail(self):
		self.set_invite(status="Revoked")
		with self.assertRaises(InviteLinkError):
			self.slots(self.token)

	def set_invite(self, **values):
		frappe.db.set_value("CRM Booking Invite", self.invite, values)
