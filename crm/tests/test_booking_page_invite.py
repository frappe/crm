from urllib.parse import parse_qs, urlparse

import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import add_to_date, now_datetime
from werkzeug.datastructures import Headers

from crm.api.booking import book, to_iso
from crm.api.booking_invites.invites import create_invite
from crm.tests import make_default_outgoing_email_account
from crm.tests.test_booking import next_monday
from crm.tests.test_booking_invites import make_deal, make_lead, make_page, make_user
from crm.www import crm_book

HOST = "invite-host@example.com"
NOAH = "noah.kim@summit.example"


class TestBookingPageWithInvite(IntegrationTestCase):
	def setUp(self):
		frappe.set_user("Administrator")
		make_user(HOST, "Sales User")
		frappe.db.set_value(
			"User", HOST, {"first_name": "Sarah", "last_name": "Chen", "full_name": "Sarah Chen"}
		)
		self.page = make_page([HOST], min_notice=0, max_days_ahead=30)
		self.lead = make_lead(HOST)
		self.invite, self.token = self.make_invite(self.lead)

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def make_invite(self, record):
		frappe.set_user(HOST)
		try:
			made = create_invite(record.doctype, record.name, self.page.name)
		finally:
			frappe.set_user("Administrator")
		return made["name"], parse_qs(urlparse(made["url"]).query)["invite"][0]

	def render(self, invite=None, page=None):
		frappe.set_user("Guest")
		frappe.local.response_headers = Headers()
		frappe.local.form_dict = frappe._dict(route=(page or self.page).route)
		if invite:
			frappe.local.form_dict.invite = invite
		try:
			return crm_book.get_context(frappe._dict())
		finally:
			frappe.set_user("Administrator")

	def assert_hidden(self, context, *secrets):
		page = frappe.as_json(context)
		for secret in secrets:
			self.assertNotIn(secret, page)

	def test_an_open_link_greets_the_guest_with_a_masked_email(self):
		context = self.render(self.token)
		self.assertEqual(
			context.invite,
			{
				"state": "open",
				"rep_name": "Sarah Chen",
				"rep_first_name": "Sarah",
				"guest": {"first_name": "Noah", "last_name": "Kim", "email_masked": "n•••@summit.example"},
			},
		)
		self.assert_hidden(context, NOAH, "noah.kim", self.token, self.lead.name, self.invite)

	def test_the_guest_is_read_live_from_the_record(self):
		frappe.db.set_value("CRM Lead", self.lead.name, {"first_name": "Noa", "email": "Noa@Fixed.example"})
		guest = self.render(self.token).invite["guest"]
		self.assertEqual((guest["first_name"], guest["email_masked"]), ("Noa", "n•••@fixed.example"))

	def test_a_converted_lead_shows_its_deal(self):
		deal = make_deal(HOST)
		frappe.db.set_value(
			"CRM Deal", deal.name, {"first_name": "Noah", "last_name": "Deal", "lead": self.lead.name}
		)
		frappe.db.set_value("CRM Lead", self.lead.name, "converted", 1)
		self.assertEqual(self.render(self.token).invite["guest"]["last_name"], "Deal")

	def test_a_used_link_names_no_one_and_hides_the_booking_token(self):
		make_default_outgoing_email_account("_Test Booking", "booking@example.com")
		frappe.set_user("Guest")
		booked = book(self.page.route, to_iso(next_monday().replace(hour=9)), values={}, invite=self.token)
		frappe.set_user("Administrator")

		context = self.render(self.token)
		self.assertEqual(context.invite, {"state": "booked"})
		self.assert_hidden(context, booked["token"], NOAH, "Noah", self.token)

	def test_an_expired_link_names_only_the_rep(self):
		frappe.db.set_value(
			"CRM Booking Invite", self.invite, "expires_on", add_to_date(now_datetime(), days=-1)
		)
		context = self.render(self.token)
		self.assertEqual(
			context.invite, {"state": "expired", "rep_name": "Sarah Chen", "rep_first_name": "Sarah"}
		)
		self.assert_hidden(context, NOAH, "Noah", self.token)

	def test_every_dead_link_renders_the_same_page(self):
		revoked_invite, revoked = self.make_invite(self.lead)
		frappe.db.set_value("CRM Booking Invite", revoked_invite, "status", "Revoked")
		unknown = self.render("not-a-token")
		self.assertEqual(unknown.invite, {"state": "dead"})
		self.assertEqual(without_csrf(self.render(revoked)), without_csrf(unknown))

		other_page = make_page([HOST], title="Other")
		self.assertEqual(self.render(self.token, page=other_page).invite, {"state": "dead"})

	def test_no_referrer_only_with_an_invite(self):
		self.render(self.token)
		self.assertEqual(frappe.local.response_headers.get("Referrer-Policy"), "no-referrer")
		context = self.render()
		self.assertIsNone(frappe.local.response_headers.get("Referrer-Policy"))
		self.assertIsNone(context.get("invite"))

	def test_the_page_renders_each_state_without_the_guest_email(self):
		for token in (self.token, "not-a-token"):
			with self.subTest(token=token[:4]):
				html = frappe.render_template("crm/www/crm_book.html", self.render(token))
				self.assertIn("step-link", html)
				self.assertNotIn(NOAH, html)
				self.assertNotIn(self.token, html)


def without_csrf(context):
	return frappe.as_json({k: v for k, v in context.items() if k != "csrf_token"})
