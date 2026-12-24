import sqlite3
from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from crm.fcrm import sidebar
from crm.search_sqlite import CRMSearch, clear_parent_doctypes_cache, find_parent_doctypes
from crm.tests import load_crm_user_test_records
from crm.tests.test_sidebar import new_doctype_row, new_section

SALES_USER = "crm.user1@example.com"
OTHER_SALES_USER = "crm.user2@example.com"
FILLER = "lorem ipsum dolor " * 10


class CRMSearchForTest(CRMSearch):
	INDEX_NAME = "test_crm_search.db"


class TestCRMSearch(IntegrationTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		load_crm_user_test_records()
		set_site_sidebar_doctypes("ToDo")
		cls.own_lead = make_lead(SALES_USER)
		cls.source_lead = make_lead(OTHER_SALES_USER)
		cls.other_lead = make_lead(OTHER_SALES_USER)
		cls.deal = make_deal(SALES_USER, lead=cls.source_lead)

		cls.comment = add_comment("CRM Lead", cls.own_lead, f"{FILLER} commentmarker")
		cls.note = add_note("CRM Lead", cls.own_lead, f"{FILLER} notemarker")
		cls.email = add_email("CRM Lead", cls.own_lead, f"<p>{FILLER} emailmarker</p>")
		add_comment("CRM Lead", cls.other_lead, "otherleadmarker")
		add_comment("CRM Lead", cls.source_lead, "sourceleadmarker")

		add_email(
			"CRM Lead",
			cls.own_lead,
			"<p>Sounds good</p><div class='gmail_quote'>On Monday Ada wrote:"
			"<blockquote>gmailquotemarker</blockquote></div>",
		)
		add_email(
			"CRM Lead",
			cls.own_lead,
			"Sounds good\n\nOn Mon, Jan 5, 2026 at 10:00 AM Ada <ada@example.com> wrote:\n> plainquotemarker",
		)

		cls.own_todo = make_todo(SALES_USER)
		cls.todo_comment = add_comment("ToDo", cls.own_todo, "owntodomarker")
		cls.other_todo = make_todo("Administrator")
		add_comment("ToDo", cls.other_todo, "othertodomarker")
		cls.excluded = [
			("Comment", add_comment("CRM Lead", cls.own_lead, "excludedmarker", comment_type="Info")),
			(
				"Communication",
				add_email("CRM Lead", cls.own_lead, "excludedmarker", communication_type="Automated Message"),
			),
			(
				"Communication",
				add_email("CRM Lead", cls.own_lead, "excludedmarker", communication_medium="Phone"),
			),
		]
		cls.other_doctype_rows = [
			("Comment", add_comment("User", "Administrator", "otherdoctypemarker")),
			("FCRM Note", add_note("User", "Administrator", "otherdoctypemarker")),
			("Communication", add_email("User", "Administrator", "otherdoctypemarker")),
		]

		cls.search = CRMSearchForTest()
		cls.search.drop_index()
		cls.search.build_index()

	@classmethod
	def tearDownClass(cls):
		cls.search.drop_index()
		super().tearDownClass()
		clear_parent_doctypes_cache()

	def setUp(self):
		frappe.set_user(SALES_USER)
		self.addCleanup(frappe.set_user, "Administrator")

	def hit_ids(self, query):
		return [hit["id"] for hit in self.search.search(query)["results"]]

	def test_comment_note_and_email_match_text_past_the_first_100_characters(self):
		self.assertEqual(self.hit_ids("commentmarker"), [f"Comment:{self.comment}"])
		self.assertEqual(self.hit_ids("notemarker"), [f"FCRM Note:{self.note}"])
		self.assertEqual(self.hit_ids("emailmarker"), [f"Communication:{self.email}"])

	def test_hit_carries_its_parent_record(self):
		[hit] = self.search.search("commentmarker")["results"]

		self.assertEqual(hit["parent"], f"CRM Lead:{self.own_lead}")
		self.assertIn("<mark>commentmarker</mark>", hit["content"])

	def test_email_does_not_match_text_only_in_its_quoted_reply(self):
		self.assertEqual(self.hit_ids("gmailquotemarker"), [])
		self.assertEqual(self.hit_ids("plainquotemarker"), [])
		self.assertEqual(len(self.hit_ids("sounds good")), 2)

	def test_automated_and_non_email_communications_and_non_comment_comments_are_not_indexed(self):
		frappe.set_user("Administrator")

		self.assertEqual(self.hit_ids("excludedmarker"), [])
		self.assert_rejected_when_queued(self.excluded)

	def test_comment_on_a_doctype_in_the_sidebar_is_found(self):
		self.assertEqual(self.hit_ids("owntodomarker"), [f"Comment:{self.todo_comment}"])

	def test_comment_on_a_sidebar_record_the_user_cannot_read_is_hidden(self):
		self.assertEqual(self.hit_ids("othertodomarker"), [])
		self.assertNotIn(f"ToDo:{self.other_todo}", self.search.get_search_filters()["parent"])

		frappe.set_user("Administrator")
		self.assertEqual(len(self.hit_ids("othertodomarker")), 1)

	def test_a_doctype_leaves_the_index_with_the_sidebar_and_comes_back_with_it(self):
		frappe.set_user("Administrator")
		self.addCleanup(set_site_sidebar_doctypes, "ToDo")

		set_site_sidebar_doctypes()
		search = CRMSearchForTest()
		search.sync_parent_doctypes()
		self.assertNotIn("ToDo", search.parent_doctypes)
		self.assertEqual(self.hit_ids("owntodomarker"), [])
		self.assertEqual(self.hit_ids("commentmarker"), [f"Comment:{self.comment}"])

		set_site_sidebar_doctypes("ToDo")
		CRMSearchForTest().sync_parent_doctypes()
		self.assertEqual(self.hit_ids("owntodomarker"), [f"Comment:{self.todo_comment}"])

	def test_parents_are_lead_deal_and_every_doctype_the_site_sidebar_opens(self):
		parents = find_parent_doctypes()

		for doctype in ("CRM Lead", "CRM Deal", "Contact", "CRM Organization", "ToDo"):
			self.assertIn(doctype, parents)
		self.assertNotIn("User", parents)

	def test_parents_are_lead_and_deal_until_migrate_adds_the_sidebar_column(self):
		with patch.object(frappe.db, "has_column", return_value=False):
			self.assertEqual(find_parent_doctypes(), ["CRM Deal", "CRM Lead"])

	def test_a_site_layer_change_syncs_the_index_and_a_user_layer_change_does_not(self):
		frappe.set_user("Administrator")
		with patch("crm.search_sqlite.frappe.enqueue") as enqueue:
			set_site_sidebar_doctypes("ToDo", "Note")
			enqueue.assert_called_once()
			self.assertEqual(enqueue.call_args.args, ("crm.search_sqlite.sync_parent_doctypes",))

			enqueue.reset_mock()
			state = sidebar.get_layer("user")
			sidebar.save(
				"user", [*state["items"], new_section("Mine")], state["modified"], state["site_modified"]
			)
			enqueue.assert_not_called()

	def test_rows_on_other_doctypes_are_not_indexed(self):
		frappe.set_user("Administrator")

		self.assertEqual(self.hit_ids("otherdoctypemarker"), [])
		self.assert_rejected_when_queued(self.other_doctype_rows)

	def assert_rejected_when_queued(self, rows):
		"""The index queue loads rows by name, bypassing the build's filters."""
		for doctype, name in rows:
			self.assertIsNone(self.search.prepare_document(frappe.get_doc(doctype, name)))

	def test_search_filters_are_the_readable_records_of_parent_doctypes(self):
		parents = self.search.get_search_filters()["parent"]

		self.assertFalse(self.search.is_post_filter_required)
		self.assertIn(f"CRM Lead:{self.own_lead}", parents)
		self.assertIn(f"CRM Deal:{self.deal}", parents)
		self.assertIn(f"ToDo:{self.own_todo}", parents)
		self.assertNotIn(f"CRM Lead:{self.other_lead}", parents)
		self.assertEqual(self.hit_ids("otherleadmarker"), [])

	def test_search_filters_leave_out_an_unreadable_source_lead_of_a_readable_deal(self):
		parents = self.search.get_search_filters()["parent"]

		self.assertIn(f"CRM Deal:{self.deal}", parents)
		self.assertNotIn(f"CRM Lead:{self.source_lead}", parents)
		self.assertEqual(self.hit_ids("sourceleadmarker"), [])

	def test_too_many_readable_records_switch_to_post_filtering(self):
		with patch("crm.search_sqlite.PREFILTER_LIMIT", 0):
			self.assertEqual(self.search.get_search_filters(), {})

		self.assertTrue(self.search.is_post_filter_required)

	def test_index_write_errors_do_not_break_a_comment_insert(self):
		locked = sqlite3.OperationalError("database is locked")
		with (
			patch("frappe.search.sqlite_search.get_search_classes", return_value=[CRMSearchForTest]),
			patch.object(CRMSearchForTest, "add_to_queue", side_effect=locked),
			patch.object(CRMSearchForTest, "sql", side_effect=locked),
		):
			name = add_comment("CRM Lead", self.own_lead, "lockedmarker")
			self.search.index_doc("Comment", name)
			self.search.remove_doc("Comment", name)

		self.assertTrue(frappe.db.exists("Comment", name))


def set_site_sidebar_doctypes(*doctypes):
	"""Save the site layer of CRM's sidebar as one section of `doctypes` over the shipped rows."""
	state = sidebar.get_layer("site")
	rows = [new_section("Search"), *(new_doctype_row(doctype) for doctype in doctypes)] if doctypes else []
	sidebar.save("site", [*state["below"], *rows], state["modified"], None)
	clear_parent_doctypes_cache()


def make_todo(allocated_to):
	doc = frappe.get_doc(
		{
			"doctype": "ToDo",
			"description": "Search todo",
			"allocated_to": allocated_to,
			"assigned_by": allocated_to,
		}
	)
	return doc.insert(ignore_permissions=True).name


def make_lead(owner):
	doc = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Search", "lead_owner": owner})
	return doc.insert(ignore_permissions=True).name


def make_deal(owner, lead):
	doc = frappe.get_doc(
		{"doctype": "CRM Deal", "deal_owner": owner, "organization": "Search Org", "lead": lead}
	)
	doc.flags.ignore_mandatory = True
	doc.flags.ignore_links = True
	return doc.insert(ignore_permissions=True).name


def add_comment(doctype, name, content, comment_type="Comment"):
	doc = frappe.get_doc(
		{
			"doctype": "Comment",
			"comment_type": comment_type,
			"comment_email": SALES_USER,
			"reference_doctype": doctype,
			"reference_name": name,
			"content": content,
		}
	)
	return doc.insert(ignore_permissions=True).name


def add_note(doctype, name, content):
	doc = frappe.get_doc(
		{
			"doctype": "FCRM Note",
			"title": "Call notes",
			"content": content,
			"reference_doctype": doctype,
			"reference_docname": name,
		}
	)
	return doc.insert(ignore_permissions=True).name


def add_email(doctype, name, content, communication_type="Communication", communication_medium="Email"):
	doc = frappe.get_doc(
		{
			"doctype": "Communication",
			"communication_type": communication_type,
			"communication_medium": communication_medium,
			"sent_or_received": "Received",
			"sender": "ada@example.com",
			"subject": "Pricing",
			"content": content,
			"reference_doctype": doctype,
			"reference_name": name,
		}
	)
	return doc.insert(ignore_permissions=True).name
