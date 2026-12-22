from unittest.mock import patch

import frappe
from frappe.share import add as share

from crm.api.inbox import get_possible_matches
from crm.record_search import RECORD_SEARCHES
from crm.tests.test_home import AGENT, MANAGER
from crm.tests.test_inbox import ITEM
from crm.tests.test_inbox_unmatched import UnmatchedTestCase, miss_call, receive_email, rows
from crm.tests.test_record_search import build_empty_index

SENDER = "zephyra.quill@quillfeather.io"
NUMBER = "+15550007777"


class TestPossibleMatches(UnmatchedTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		for search_class in RECORD_SEARCHES.values():
			cls.enterClassContext(patch.object(search_class, "INDEX_NAME", f"test_{search_class.INDEX_NAME}"))
			build_empty_index(search_class)

	@classmethod
	def tearDownClass(cls):
		for search_class in RECORD_SEARCHES.values():
			search_class().drop_index()
		super().tearDownClass()

	def email_row(self, sender=SENDER, name="Zephyra Quill", user=AGENT):
		# records made after the email: an exact match would put the email on the record
		receive_email(self.account, sender=sender, sender_full_name=name)
		return rows(user=user, sender=sender)[0].name

	def call_row(self, number=NUMBER):
		miss_call(receiver=AGENT, number=number)
		return rows(user=AGENT, sender=number)[0].name

	def matches(self, item, user=AGENT, limit=5):
		frappe.set_user(user)
		try:
			return get_possible_matches(item, limit)
		finally:
			frappe.set_user("Administrator")

	def found(self, item, **kwargs):
		return [(row["doctype"], row["name"], row["reason"]) for row in self.matches(item, **kwargs)]

	def test_exact_email_on_a_lead_a_deal_or_a_deal_contact(self):
		item = self.email_row(name="")
		lead = make_lead(email=SENDER.upper())
		deal = make_deal(contact=make_contact(email=SENDER))
		other_deal = make_deal(contact=make_contact(email=SENDER), primary=False)
		self.assertEqual(
			set(self.found(item)),
			{("CRM Lead", lead, "email"), ("CRM Deal", deal, "email"), ("CRM Deal", other_deal, "email")},
		)
		row = next(row for row in self.matches(item) if row["name"] == lead)
		self.assertEqual(row["matched_on"], SENDER)
		self.assertEqual(row["title"], "Match Lead")
		self.assertEqual(row["status"], frappe.db.get_value("CRM Lead", lead, "status"))

	def test_same_phone_in_any_format_on_a_lead_or_a_deal_contact(self):
		item = self.call_row()
		lead = make_lead(mobile_no="+1 (555) 000-7777")
		deal = make_deal(contact=make_contact(phone="1 555 000 7777"))
		make_lead(mobile_no="+1 555 000 7778")
		self.assertEqual(set(self.found(item)), {("CRM Lead", lead, "phone"), ("CRM Deal", deal, "phone")})
		row = next(row for row in self.matches(item) if row["name"] == lead)
		self.assertEqual(row["matched_on"], "+1 (555) 000-7777")

	def test_same_company_domain_on_a_lead_contact_or_organization_website(self):
		item = self.email_row(name="")
		lead = make_lead(email="otto@mail.quillfeather.io")
		deal = make_deal(contact=make_contact(email="ida@quillfeather.io"))
		organization = (
			frappe.get_doc(
				{
					"doctype": "CRM Organization",
					"organization_name": "Quillfeather",
					"website": "https://www.quillfeather.io/",
				}
			)
			.insert()
			.name
		)
		org_deal = make_deal(organization=organization)
		make_lead(email="someone@notquillfeather.io")
		self.assertEqual(
			set(self.found(item)),
			{("CRM Lead", lead, "domain"), ("CRM Deal", deal, "domain"), ("CRM Deal", org_deal, "domain")},
		)
		self.assertEqual({row["matched_on"] for row in self.matches(item)}, {"quillfeather.io"})

	def test_free_mail_domain_is_no_signal(self):
		item = self.email_row(sender="zq.unique@gmail.com", name="")
		make_lead(email="someone.else@gmail.com")
		self.assertEqual(self.found(item), [])

	def test_similar_name_only_when_the_sender_has_a_real_name(self):
		lead = make_lead(first_name="Zephyra", last_name="Quill")
		deal = make_deal(contact=make_contact(first_name="Zephyra", last_name="Quill"))
		item = self.email_row()
		self.assertEqual(set(self.found(item)), {("CRM Lead", lead, "name"), ("CRM Deal", deal, "name")})
		self.assertEqual(self.matches(item)[0]["matched_on"], "Zephyra Quill")
		self.assertEqual(
			self.found(self.email_row(sender="zq@quillmail.example", name="zq@quillmail.example")), []
		)

	def test_similar_name_is_the_record_name_not_its_other_text(self):
		make_lead(organization="Zephyra Quill Works")
		make_lead(email="zephyra.quill@elsewhere.example")
		self.assertEqual(self.found(self.email_row(sender="zq.name@gmail.com")), [])

	def test_a_name_too_common_for_the_index_is_no_signal(self):
		make_lead(first_name="Zephyra", last_name="Quill")
		make_lead(first_name="Zephyra", last_name="Quill")
		item = self.email_row(sender="zq.name@gmail.com")
		with patch("crm.api.inbox.unmatched.matches.MAX_INDEX_MATCHES", 1):
			self.assertEqual(self.found(item), [])

	def test_strongest_reason_first_then_newest(self):
		item = self.email_row()
		by_email = make_lead(email=SENDER)
		older_by_name = make_lead(first_name="Zephyra", last_name="Quill")
		newer_by_name = make_lead(first_name="Zephyra", last_name="Quill")
		frappe.db.set_value(
			"CRM Lead", older_by_name, "modified", "2026-01-01 00:00:00", update_modified=False
		)
		names = [name for _doctype, name, _reason in self.found(item)]
		self.assertEqual(names, [by_email, newer_by_name, older_by_name])

	def test_a_converted_lead_shows_as_its_deal_once(self):
		item = self.email_row()
		lead = make_lead(email=SENDER, first_name="Zephyra", last_name="Quill")
		deal = make_deal(lead=lead, contact=make_contact(email=SENDER))
		frappe.db.set_value("CRM Lead", lead, "converted", 1)
		self.assertEqual(self.found(item), [("CRM Deal", deal, "email")])

	def test_a_contact_with_no_deal_is_not_shown(self):
		item = self.email_row()
		make_contact(email=SENDER, first_name="Zephyra", last_name="Quill")
		self.assertEqual(self.found(item), [])

	def test_only_records_the_user_can_write(self):
		item = self.email_row()
		readable = make_lead(email=SENDER, lead_owner=MANAGER)
		share("CRM Lead", readable, AGENT, read=1, write=0)
		writable = make_lead(email=SENDER)
		self.assertEqual(self.found(item), [("CRM Lead", writable, "email")])
		frappe.set_user(AGENT)
		self.assertTrue(frappe.has_permission("CRM Lead", "read", readable))
		frappe.set_user("Administrator")

	def test_only_the_users_own_unmatched_row(self):
		item = self.email_row()
		with self.assertRaises(frappe.PermissionError):
			self.matches(item, user=MANAGER)
		lead = make_lead(email=SENDER)
		frappe.db.set_value(ITEM, item, {"reference_doctype": "CRM Lead", "reference_name": lead})
		with self.assertRaises(frappe.PermissionError):
			self.matches(item)

	def test_limit_is_kept_between_1_and_10(self):
		item = self.email_row(name="")
		for _index in range(12):
			make_lead(email=SENDER)
		self.assertEqual(len(self.matches(item, limit=50)), 10)
		self.assertEqual(len(self.matches(item, limit=0)), 1)
		self.assertEqual(len(self.matches(item)), 5)


def make_lead(lead_owner=AGENT, first_name="Match", last_name="Lead", **values) -> str:
	return (
		frappe.get_doc(
			{
				"doctype": "CRM Lead",
				"first_name": first_name,
				"last_name": last_name,
				"lead_owner": lead_owner,
				**values,
			}
		)
		.insert()
		.name
	)


def make_contact(email=None, phone=None, first_name="Match", last_name="Contact") -> str:
	contact = frappe.get_doc({"doctype": "Contact", "first_name": first_name, "last_name": last_name})
	if email:
		contact.append("email_ids", {"email_id": email, "is_primary": 1})
	if phone:
		contact.append("phone_nos", {"phone": phone, "is_primary_mobile_no": 1})
	return contact.insert().name


def make_deal(contact=None, primary=True, lead=None, **values) -> str:
	deal = frappe.get_doc({"doctype": "CRM Deal", "lead": lead, "deal_owner": AGENT, **values})
	if contact:
		deal.append("contacts", {"contact": contact, "is_primary": int(primary)})
	deal.flags.ignore_mandatory = True
	return deal.insert().name
