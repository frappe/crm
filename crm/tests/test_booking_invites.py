import hashlib
from datetime import datetime, timedelta
from unittest.mock import call, patch
from urllib.parse import parse_qs, urlparse

import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import add_to_date, get_datetime, now_datetime
from frappe.utils.nestedset import rebuild_tree

from crm.api import booking_invites
from crm.api.booking_invites.invites import InviteLinkError, find_invite, get_open_invite, invite_state
from crm.fcrm.doctype.crm_deal.test_crm_deal import create_test_contact, create_test_user_with_role
from crm.tests.test_record_api import AgentApiRules

HOST = "invite-host@example.com"
PEER = "invite-peer@example.com"
MANAGER = "invite-manager@example.com"


class BookingInviteTestCase(IntegrationTestCase):
	def setUp(self):
		frappe.set_user("Administrator")
		make_user(HOST, "Sales User")
		make_user(PEER, "Sales User")
		make_user(MANAGER, "Sales User", "Sales Manager")
		self.page = make_page([HOST])
		self.lead = make_lead(HOST)

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def create_as(self, user, record=None, page=None):
		record = record or self.lead
		frappe.set_user(user)
		try:
			return booking_invites.create(record.doctype, record.name, (page or self.page).name)
		finally:
			frappe.set_user("Administrator")

	def call_as(self, user, method, *args):
		frappe.set_user(user)
		try:
			return method(*args)
		finally:
			frappe.set_user("Administrator")


class TestCreate(BookingInviteTestCase):
	def test_create_returns_a_link_whose_token_hashes_to_the_stored_hash(self):
		invite = self.create_as(HOST)

		url = urlparse(invite["url"])
		self.assertEqual(url.path, f"/crm-book/{self.page.route}")
		token = parse_qs(url.query)["invite"][0]
		self.assertGreaterEqual(len(token), 43)
		stored = frappe.get_doc("CRM Booking Invite", invite["name"])
		self.assertEqual(stored.token_hash, hashlib.sha256(token.encode()).hexdigest())
		self.assertEqual(
			(stored.reference_doctype, stored.reference_docname, stored.host, stored.status),
			("CRM Lead", self.lead.name, HOST, "Open"),
		)

	def test_the_plain_token_is_kept_only_encrypted(self):
		invite = self.create_as(HOST)
		token = parse_qs(urlparse(invite["url"]).query)["invite"][0]

		row = frappe.db.sql("select * from `tabCRM Booking Invite` where name=%s", invite["name"], as_dict=1)[
			0
		]
		self.assertNotIn(token, [str(value) for value in row.values()])
		stored = frappe.get_doc("CRM Booking Invite", invite["name"])
		self.assertEqual(stored.get_password("token"), token)

	def test_a_link_expires_in_fourteen_days(self):
		invite = self.create_as(HOST)
		expected = add_to_date(now_datetime(), days=14)
		self.assertLess(abs(get_datetime(invite["expires_on"]) - expected), timedelta(minutes=1))

	def test_works_for_a_deal(self):
		deal = make_deal(HOST)
		invite = self.create_as(HOST, deal)
		self.assertEqual(
			frappe.db.get_value("CRM Booking Invite", invite["name"], "reference_docname"), deal.name
		)

	def test_refused_without_write_on_the_record(self):
		others = make_lead(PEER)
		with self.assertRaises(frappe.PermissionError):
			self.create_as(HOST, others)
		self.assertFalse(frappe.db.exists("CRM Booking Invite", {"reference_docname": others.name}))

	def test_refused_for_a_page_the_user_does_not_host(self):
		page = make_page([PEER])
		with self.assertRaises(frappe.PermissionError):
			self.create_as(HOST, page=page)

	def test_a_manager_must_host_the_page_too(self):
		with self.assertRaises(frappe.PermissionError):
			self.create_as(MANAGER)

	def test_refused_for_a_disabled_page(self):
		self.page.db_set("enabled", 0)
		with self.assertRaises(frappe.ValidationError):
			self.create_as(HOST)

	def test_refused_for_a_record_without_an_email(self):
		lead = make_lead(HOST, email=None)
		with self.assertRaises(frappe.ValidationError):
			self.create_as(HOST, lead)

	def test_refused_for_other_doctypes(self):
		frappe.set_user(HOST)
		try:
			with self.assertRaises(frappe.FrappeTypeError):
				booking_invites.create("Contact", "x", self.page.name)
		finally:
			frappe.set_user("Administrator")


class TestCreateReusesTheOpenLink(BookingInviteTestCase):
	def test_the_same_rep_gets_the_same_link_for_the_same_record_and_page(self):
		first, second = self.create_as(HOST), self.create_as(HOST)
		self.assertEqual((second["name"], second["url"]), (first["name"], first["url"]))
		self.assertEqual(frappe.db.count("CRM Booking Invite", {"reference_docname": self.lead.name}), 1)

	def test_create_locks_the_record_so_two_dialogs_cannot_make_two_links(self):
		get_value = frappe.db.get_value
		with patch.object(frappe.db, "get_value", side_effect=get_value) as spy:
			self.create_as(HOST)
		self.assertIn(call(self.lead.doctype, self.lead.name, "email", for_update=True), spy.call_args_list)

	def test_create_says_whether_and_how_the_link_went_out(self):
		invite = self.create_as(HOST)
		self.assertEqual(invite["shared_by"], "")
		self.call_as(HOST, booking_invites.mark_shared, invite["name"])
		self.assertEqual(self.create_as(HOST)["shared_by"], "Copy")

	def test_another_rep_gets_their_own_link(self):
		page = make_page([HOST, PEER])
		assign(self.lead, PEER)
		mine, theirs = self.create_as(HOST, page=page), self.create_as(PEER, page=page)
		self.assertNotEqual(mine["url"], theirs["url"])
		self.assertEqual(frappe.db.get_value("CRM Booking Invite", theirs["name"], "host"), PEER)

	def test_another_page_or_record_gets_its_own_link(self):
		first = self.create_as(HOST)
		other_page = self.create_as(HOST, page=make_page([HOST]))
		other_lead = self.create_as(HOST, make_lead(HOST))
		self.assertEqual(len({first["url"], other_page["url"], other_lead["url"]}), 3)

	def test_a_revoked_booked_or_expired_link_is_replaced_by_a_new_one(self):
		cases = {
			"revoked": {"status": "Revoked"},
			"booked": {"status": "Booked"},
			"expired": {"expires_on": add_to_date(now_datetime(), days=-1)},
		}
		for case, values in cases.items():
			with self.subTest(case):
				frappe.db.savepoint("reuse_case")
				first = self.create_as(HOST)
				frappe.db.set_value("CRM Booking Invite", first["name"], values)
				second = self.create_as(HOST)
				self.assertNotEqual(second["name"], first["name"])
				self.assertNotEqual(second["url"], first["url"])
				self.assertEqual(second["shared_by"], "")
				frappe.db.rollback(save_point="reuse_case")


class TestCreateWithSalesHierarchy(BookingInviteTestCase):
	"""MANAGER heads HOST; PEER is outside that team."""

	def setUp(self):
		super().setUp()
		frappe.db.delete("CRM Sales Hierarchy", {"user": ["in", [HOST, PEER, MANAGER]]})
		head = hierarchy_node(MANAGER, is_group=1)
		hierarchy_node(HOST, reports_to=head)
		hierarchy_node(PEER)
		rebuild_tree("CRM Sales Hierarchy")
		frappe.db.set_single_value("FCRM Settings", "enable_sales_hierarchy", 1)
		self.page = make_page([HOST, MANAGER, PEER])

	def test_a_manager_in_the_hierarchy_makes_links_for_their_team_only(self):
		self.assertTrue(self.create_as(MANAGER, make_lead(HOST)))
		with self.assertRaises(frappe.PermissionError):
			self.create_as(MANAGER, make_lead(PEER))

	def test_a_sales_user_cannot_make_links_for_a_peers_record(self):
		with self.assertRaises(frappe.PermissionError):
			self.create_as(PEER, make_lead(HOST))


class TestHostedPages(BookingInviteTestCase):
	def test_lists_only_enabled_pages_the_user_hosts(self):
		make_page([PEER])
		make_page([HOST], enabled=0)
		shared = make_page([PEER, HOST], title="Onboarding", duration=45)

		pages = self.call_as(HOST, booking_invites.hosted_pages)
		self.assertEqual(
			sorted((p["name"], p["title"], p["duration"]) for p in pages),
			sorted([(self.page.name, "Product demo", 30), (shared.name, "Onboarding", 45)]),
		)

	def test_a_user_hosting_nothing_gets_nothing(self):
		self.assertEqual(self.call_as(MANAGER, booking_invites.hosted_pages), [])


class TestMarkShared(BookingInviteTestCase):
	def test_mark_shared_records_a_manual_copy(self):
		invite = self.create_as(HOST)
		self.assertEqual(self.call_as(HOST, booking_invites.mark_shared, invite["name"]), {})
		self.assertEqual(
			frappe.db.get_value("CRM Booking Invite", invite["name"], ["shared", "shared_by"]), (1, "Copy")
		)

	def test_a_reader_without_write_cannot_mark_shared(self):
		invite = self.create_as(HOST)
		hand_over(self.lead, PEER)
		reader = create_test_user_with_role("invite-reader@example.com", "CRM Lead")
		assign(self.lead, reader)
		with self.assertRaises(frappe.PermissionError):
			self.call_as(reader, booking_invites.mark_shared, invite["name"])
		self.assertEqual(frappe.db.get_value("CRM Booking Invite", invite["name"], "shared"), 0)

	def test_a_rep_who_lost_the_record_cannot_mark_its_link_shared(self):
		invite = self.create_as(HOST)
		hand_over(self.lead, PEER)
		with self.assertRaises(frappe.PermissionError):
			self.call_as(HOST, booking_invites.mark_shared, invite["name"])

	def test_a_deal_pointed_at_a_converted_lead_by_hand_cannot_mark_its_link_shared(self):
		invite = self.create_as(HOST)
		convert(self.lead, make_deal(HOST))
		make_deal(PEER).db_set("lead", self.lead.name)
		with self.assertRaises(frappe.PermissionError):
			self.call_as(PEER, booking_invites.mark_shared, invite["name"])


class TestRevoke(BookingInviteTestCase):
	def test_the_host_revokes_an_open_link(self):
		invite = self.create_as(HOST)
		self.assertEqual(self.call_as(HOST, booking_invites.revoke, invite["name"]), {"status": "Revoked"})
		revoked = frappe.db.get_value(
			"CRM Booking Invite", invite["name"], ["status", "revoked_by", "revoked_on"], as_dict=True
		)
		self.assertEqual((revoked.status, revoked.revoked_by), ("Revoked", HOST))
		self.assertLess(abs(now_datetime() - revoked.revoked_on), timedelta(minutes=1))

	def test_another_sales_user_cannot_revoke_even_when_they_read_the_record(self):
		invite = self.create_as(HOST)
		assign(self.lead, PEER)
		with self.assertRaises(frappe.PermissionError):
			self.call_as(PEER, booking_invites.revoke, invite["name"])
		self.assertEqual(frappe.db.get_value("CRM Booking Invite", invite["name"], "status"), "Open")

	def test_a_manager_who_sees_all_bookings_revokes(self):
		invite = self.create_as(HOST)
		self.assertEqual(self.call_as(MANAGER, booking_invites.revoke, invite["name"]), {"status": "Revoked"})
		self.assertEqual(frappe.db.get_value("CRM Booking Invite", invite["name"], "revoked_by"), MANAGER)

	def test_only_an_open_link_can_be_revoked(self):
		invite = self.create_as(HOST)
		frappe.db.set_value("CRM Booking Invite", invite["name"], "status", "Booked")
		with self.assertRaises(frappe.ValidationError):
			self.call_as(HOST, booking_invites.revoke, invite["name"])
		self.assertEqual(frappe.db.get_value("CRM Booking Invite", invite["name"], "status"), "Booked")

	def test_an_expired_link_cannot_be_revoked(self):
		invite = self.create_as(HOST)
		frappe.db.set_value(
			"CRM Booking Invite", invite["name"], "expires_on", add_to_date(now_datetime(), days=-1)
		)
		with self.assertRaises(frappe.ValidationError):
			self.call_as(HOST, booking_invites.revoke, invite["name"])
		self.assertEqual(frappe.db.get_value("CRM Booking Invite", invite["name"], "status"), "Open")


class TestRevokeWithSalesHierarchy(TestCreateWithSalesHierarchy):
	def test_a_manager_inside_the_hierarchy_revokes_only_their_own_links(self):
		invite = self.create_as(HOST)
		with self.assertRaises(frappe.PermissionError):
			self.call_as(MANAGER, booking_invites.revoke, invite["name"])


class TestInvitePermissions(BookingInviteTestCase):
	def test_readers_of_the_record_the_host_and_managers_read_an_invite(self):
		invite = self.create_as(HOST)["name"]
		reader = make_user("invite-assignee@example.com", "Sales User")
		assign(self.lead, reader)
		for user in (HOST, reader, MANAGER):
			self.assertTrue(frappe.has_permission("CRM Booking Invite", "read", invite, user=user), user)
			self.assertEqual(self.list_as(user), [invite], user)

		self.assertFalse(frappe.has_permission("CRM Booking Invite", "read", invite, user=PEER))
		self.assertEqual(self.list_as(PEER), [])

	def test_the_host_cannot_edit_an_invite_from_the_desk(self):
		invite = self.create_as(HOST)["name"]
		self.assertFalse(frappe.has_permission("CRM Booking Invite", "write", invite, user=HOST))

	def list_as(self, user):
		frappe.set_user(user)
		try:
			return frappe.get_list(
				"CRM Booking Invite", filters={"reference_docname": self.lead.name}, pluck="name"
			)
		finally:
			frappe.set_user("Administrator")


class TestInvitePermissionsWithSalesHierarchy(TestCreateWithSalesHierarchy):
	def test_a_manager_inside_the_hierarchy_cannot_make_or_edit_links_from_the_desk(self):
		invite = frappe.get_doc("CRM Booking Invite", self.create_as(MANAGER, make_lead(HOST))["name"])
		self.assertFalse(frappe.has_permission("CRM Booking Invite", "write", invite, user=MANAGER))
		forged = frappe.get_doc({**invite.as_dict(), "name": None, "reference_docname": make_lead(PEER).name})
		self.assertFalse(frappe.has_permission("CRM Booking Invite", "create", forged, user=MANAGER))


class TestGetOpenInvite(BookingInviteTestCase):
	def setUp(self):
		super().setUp()
		self.invite = self.create_as(HOST)
		self.token = parse_qs(urlparse(self.invite["url"]).query)["invite"][0]

	def test_a_good_token_finds_its_invite(self):
		invite = get_open_invite(self.token, self.page.route)
		self.assertEqual(invite.name, self.invite["name"])
		self.assertEqual(invite_state(invite, self.page.route), "open")

	def test_a_dead_link_tells_the_caller_why_in_words(self):
		frappe.clear_messages()
		with self.assertRaises(InviteLinkError):
			get_open_invite("no-such-token")
		self.assertIn("This link no longer works.", [m.get("message") for m in frappe.message_log])

	def test_every_bad_link_fails_the_same_way(self):
		cases = {
			"unknown": lambda: None,
			"revoked": lambda: self.set_invite(status="Revoked"),
			"booked": lambda: self.set_invite(status="Booked"),
			"expired": lambda: self.set_invite(expires_on=add_to_date(now_datetime(), days=-1)),
			"page off": lambda: self.page.db_set("enabled", 0),
			"no longer a host": lambda: frappe.db.delete("CRM Booking Page Host", {"parent": self.page.name}),
			"host disabled": lambda: frappe.db.set_value("User", HOST, "enabled", 0),
			"record deleted": lambda: frappe.db.delete("CRM Lead", self.lead.name),
		}
		messages = set()
		for case, break_it in cases.items():
			with self.subTest(case):
				frappe.db.savepoint("invite_case")
				break_it()
				token = "not-a-token" if case == "unknown" else self.token
				with self.assertRaises(InviteLinkError) as caught:
					get_open_invite(token, self.page.route)
				messages.add(str(caught.exception))
				frappe.db.rollback(save_point="invite_case")
		self.assertEqual(len(messages), 1)

	def test_a_token_on_another_page_route_is_dead(self):
		other = make_page([HOST])
		with self.assertRaises(InviteLinkError):
			get_open_invite(self.token, other.route)
		self.assertEqual(invite_state(find_invite(self.token), other.route), "dead")

	def test_states_for_the_guest_page(self):
		invite = find_invite(self.token)
		self.assertEqual(invite_state(invite), "open")
		invite.status = "Booked"
		self.assertEqual(invite_state(invite), "booked")
		invite.status = "Open"
		invite.expires_on = add_to_date(now_datetime(), days=-1)
		self.assertEqual(invite_state(invite), "expired")
		invite.status = "Revoked"
		self.assertEqual(invite_state(invite), "dead")
		self.assertIsNone(find_invite("not-a-token"))
		self.assertIsNone(find_invite(""))

	def set_invite(self, **values):
		frappe.db.set_value("CRM Booking Invite", self.invite["name"], values)


class TestBookingInviteApiRules(AgentApiRules, IntegrationTestCase):
	api_module = booking_invites
	methods = frozenset({"hosted_pages", "create", "mark_shared", "revoke"})
	reads = frozenset({"hosted_pages"})


class TestBookingInviteContracts(BookingInviteTestCase):
	def test_hosted_pages(self):
		for page in self.call_as(HOST, booking_invites.hosted_pages):
			assert_shape(self, page, {"name": str, "title": str, "duration": int})

	def test_create(self):
		assert_shape(
			self, self.create_as(HOST), {"name": str, "url": str, "expires_on": datetime, "shared_by": str}
		)

	def test_mark_shared_and_revoke(self):
		name = self.create_as(HOST)["name"]
		self.assertEqual(self.call_as(HOST, booking_invites.mark_shared, name), {})
		assert_shape(self, self.call_as(HOST, booking_invites.revoke, name), {"status": str})


def assert_shape(test, value, shape):
	test.assertEqual(set(value), set(shape))
	for key, types in shape.items():
		test.assertIsInstance(value[key], types, key)


def make_user(email, *roles):
	if not frappe.db.exists("User", email):
		frappe.get_doc(
			{
				"doctype": "User",
				"email": email,
				"first_name": email.split("@")[0].replace("-", " ").title(),
				"send_welcome_email": 0,
				"roles": [{"role": role} for role in roles],
			}
		).insert(ignore_permissions=True)
	return email


def make_page(hosts, **kw):
	return frappe.get_doc(
		{
			"doctype": "CRM Booking Page",
			"title": "Product demo",
			"route": frappe.generate_hash(length=8).lower(),
			"duration": 30,
			"timezone": "UTC",
			"location_type": "Phone call",
			"hosts": [{"user": h} for h in hosts],
			"availability": [{"workday": "Monday", "start_time": "09:00:00", "end_time": "12:00:00"}],
			**kw,
		}
	).insert(ignore_permissions=True)


def make_lead(owner, email="noah.kim@summit.example"):
	return frappe.get_doc(
		{"doctype": "CRM Lead", "first_name": "Noah", "last_name": "Kim", "email": email, "lead_owner": owner}
	).insert(ignore_permissions=True)


def make_deal(owner):
	contact = create_test_contact(first_name="Noah", email="noah.kim@summit.example")
	return frappe.get_doc(
		{"doctype": "CRM Deal", "deal_owner": owner, "contacts": [{"contact": contact.name, "is_primary": 1}]}
	).insert(ignore_permissions=True)


def hierarchy_node(user, **kw):
	return (
		frappe.get_doc({"doctype": "CRM Sales Hierarchy", "user": user, **kw})
		.insert(ignore_permissions=True)
		.name
	)


def assign(record, user):
	from frappe.desk.form.assign_to import add

	add({"assign_to": [user], "doctype": record.doctype, "name": record.name})


def convert(lead, deal):
	deal.db_set("lead", lead.name)
	lead.db_set("converted", 1)


def hand_over(lead, owner):
	frappe.db.delete("ToDo", {"reference_type": lead.doctype, "reference_name": lead.name})
	frappe.db.delete("DocShare", {"share_doctype": lead.doctype, "share_name": lead.name})
	frappe.db.set_value(lead.doctype, lead.name, "lead_owner", owner)
