import sqlite3
from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from crm.api import command_palette
from crm.api.command_palette import _get_candidates, _search_all, _search_doctype, search_records
from crm.record_correction import MAX_CORRECTABLE_LENGTH, is_correctable
from crm.record_search import RECORD_SEARCHES, SEARCH_TYPES, can_serve
from crm.tests import load_crm_user_test_records
from crm.tests.test_search_sqlite import OTHER_SALES_USER, SALES_USER

# Builds read no record: the test indexes start empty and complete, whatever the site holds.
NO_RECORDS = {"creation": (">", "2100-01-01")}


class TestRecordSearch(IntegrationTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		load_crm_user_test_records()
		for search_class in RECORD_SEARCHES.values():
			cls.enterClassContext(patch.object(search_class, "INDEX_NAME", f"test_{search_class.INDEX_NAME}"))
			build_empty_index(search_class)

		# oldest first: the palette lists the newest 5
		cls.own_lead = make_lead(
			SALES_USER, "Quorrin Vexley", "+91 98765 43210", "q.vexley@ambermail.example"
		)
		cls.other_leads = [
			make_lead(OTHER_SALES_USER, f"Quorrin Other {index}", None, None) for index in range(6)
		]
		cls.organization = make_organization("Quorrin Orchards")
		cls.mills = make_organization("Thimbleworth Mills")
		# a past run's trigrams would miss this run's records
		for search_class in RECORD_SEARCHES.values():
			frappe.cache.delete_value(search_class().trigrams_cache_key)

	@classmethod
	def tearDownClass(cls):
		for search_class in RECORD_SEARCHES.values():
			search_class().drop_index()
		super().tearDownClass()

	def test_phone_tail_and_email_fragment_match_from_the_index(self):
		for query in ["43210", "exley@amberm"]:
			self.assertEqual(_get_candidates("CRM Lead", query), [self.own_lead])
			self.assertIn(self.own_lead, found(query, "CRM Lead"))

	def test_two_characters_and_like_wildcards_use_like(self):
		self.assertFalse(can_serve("ve"))
		self.assertFalse(can_serve("q_vexley"))
		self.assertIsNone(_get_candidates("CRM Lead", "q_vexley"))
		self.assertIn(self.own_lead, found("q_vexley", "CRM Lead"))

	def test_unreadable_candidates_are_never_returned(self):
		frappe.set_user(SALES_USER)
		# the own lead is the oldest candidate, past the first slices
		with patch.object(command_palette, "CANDIDATE_SLICES", (2, 4, 8)):
			self.assertEqual(len(_get_candidates("CRM Lead", "quorrin")), 7)
			self.assertEqual(found("quorrin", "CRM Lead"), [self.own_lead])

	def test_too_many_candidates_fall_back_to_like(self):
		frappe.set_user(SALES_USER)
		with patch.object(command_palette, "CANDIDATE_SLICES", (2, 3)):
			self.assertIsNone(_get_candidates("CRM Lead", "quorrin"))
			self.assertEqual(found("quorrin", "CRM Lead"), [self.own_lead])

	def test_candidate_slices_fill_the_limit(self):
		# 7 quorrin leads: newest first, across the slices
		with patch.object(command_palette, "CANDIDATE_SLICES", (2, 4, 8)):
			candidates = _get_candidates("CRM Lead", "quorrin")
			for limit in [1, 3, 5, 7]:
				with self.subTest(limit=limit):
					rows = _search_doctype("CRM Lead", SEARCH_TYPES["CRM Lead"], "quorrin", candidates, limit)
					self.assertEqual([row["name"] for row in rows], candidates[:limit])
		self.assertEqual(found("quorrin", "CRM Lead"), candidates[:5])

	def test_index_finds_what_like_finds(self):
		# text only the test records hold: LIKE reads the whole site
		queries = ["quorrin", "Quorrin Other", "QUORRIN ORCH", "q.vexley", "@ambermail", "nothing here"]
		for user in ["Administrator", SALES_USER]:
			frappe.set_user(user)
			for query in queries:
				for doctype, config in SEARCH_TYPES.items():
					with self.subTest(user=user, query=query, doctype=doctype):
						candidates = _get_candidates(doctype, query)
						self.assertIsNotNone(candidates)
						by_index = _search_doctype(doctype, config, query, candidates)
						self.assertEqual(by_index, _search_doctype(doctype, config, query))

	def test_accents_and_case_do_not_matter(self):
		lead = make_lead(SALES_USER, "Zoë Brontésen", None, None)
		for query in ["brontesen", "BRONTÉS", "zoe br"]:
			self.assertEqual(_get_candidates("CRM Lead", query), [lead])

	def test_a_new_record_is_searchable_at_once(self):
		lead = make_lead(SALES_USER, "Brandolin Xu", None, None)
		self.assertEqual(_get_candidates("CRM Lead", "brandolin"), [lead])

	def test_an_edit_replaces_the_old_text(self):
		lead = frappe.get_doc(
			"CRM Lead", make_lead(SALES_USER, "Calloway Nim", None, "c.nim@oldhost.example")
		)
		lead.email = "c.nim@newhost.example"
		lead.save(ignore_permissions=True)
		self.assertEqual(_get_candidates("CRM Lead", "oldhost"), [])
		self.assertEqual(_get_candidates("CRM Lead", "newhost"), [lead.name])

	def test_delete_and_rename_update_the_index(self):
		deleted = make_lead(SALES_USER, "Dashiell Ormond", None, None)
		frappe.delete_doc("CRM Lead", deleted, ignore_permissions=True)
		self.assertEqual(_get_candidates("CRM Lead", "dashiell"), [])

		renamed = frappe.rename_doc("CRM Organization", self.organization, "Quorrin Groves", force=True)
		self.assertEqual(_get_candidates("CRM Organization", "quorrin"), [renamed])

	def test_missing_or_unfinished_index_falls_back_to_like(self):
		with patch.object(RECORD_SEARCHES["CRM Lead"], "INDEX_NAME", "test_crm_records_missing.db"):
			self.assertIsNone(_get_candidates("CRM Lead", "quorrin"))
			self.assertIn(self.own_lead, found("vexley", "CRM Lead"))

		set_index_complete("CRM Lead", False)
		try:
			self.assertIsNone(_get_candidates("CRM Lead", "quorrin"))
			self.assertIn(self.own_lead, found("vexley", "CRM Lead"))
		finally:
			set_index_complete("CRM Lead", True)

	def test_a_failing_index_falls_back_to_like(self):
		error = sqlite3.OperationalError("database disk image is malformed")
		with patch.object(RECORD_SEARCHES["CRM Lead"], "get_candidates", side_effect=error):
			self.assertIn(self.own_lead, found("vexley", "CRM Lead"))

	def test_a_text_that_finds_nothing_gets_its_closest_spelling(self):
		for query, correction in [("vexlee", "vexley"), ("quorin vexley", "quorrin vexley")]:
			with self.subTest(query=query):
				rows = search_records(query, doctypes=["CRM Lead"], suggest=True)
				self.assertEqual(
					[(row["name"], row["corrected_query"]) for row in rows], [(self.own_lead, correction)]
				)

	def test_no_correction_unless_asked_or_when_the_text_finds_rows(self):
		self.assertEqual(search_records("vexlee"), [])
		rows = search_records("vexley", suggest=True)
		self.assertIn(self.own_lead, [row["name"] for row in rows])
		self.assertFalse(any("corrected_query" in row for row in rows))

	def test_ids_numbers_emails_and_phones_are_never_corrected(self):
		for query in [
			self.own_lead,
			"98765 43219",
			"+91 98765",
			"q.vexley@ambermail.exampel",
			"vexley_x",
			"ve",
		]:
			with self.subTest(query=query):
				self.assertFalse(is_correctable(query))
		self.assertFalse(is_correctable("v" * (MAX_CORRECTABLE_LENGTH + 1)))
		for query in ["vexlee", "quorin vexley", "o'brien", "jean-luc", "zoë"]:
			with self.subTest(query=query):
				self.assertTrue(is_correctable(query))
		# one digit from the lead's phone number
		self.assertEqual(search_records("98765 43219", suggest=True), [])

	def test_a_correction_needs_a_row_the_user_can_read(self):
		rows = search_records("quorrin othr", doctypes=["CRM Lead"], suggest=True)
		self.assertEqual({row["corrected_query"] for row in rows}, {"quorrin other"})
		self.assertEqual(len(rows), 5)
		frappe.set_user(SALES_USER)
		self.addCleanup(frappe.set_user, "Administrator")
		self.assertEqual(search_records("quorrin othr", doctypes=["CRM Lead"], suggest=True), [])
		# the user's own lead is still corrected
		self.assertEqual([row["name"] for row in search_records("vexlee", suggest=True)], [self.own_lead])

	def test_a_scope_corrects_within_its_doctypes(self):
		rows = search_records("thimbelworth", doctypes=["CRM Organization"], suggest=True)
		self.assertEqual(
			[(row["name"], row["corrected_query"]) for row in rows], [(self.mills, "thimbleworth")]
		)
		self.assertEqual(search_records("thimbelworth", doctypes=["CRM Lead"], suggest=True), [])
		self.assertEqual(search_records("vexlee", doctypes=["CRM Organization"], suggest=True), [])

	def test_a_missing_or_unfinished_index_offers_no_correction(self):
		with patch.object(RECORD_SEARCHES["CRM Lead"], "INDEX_NAME", "test_crm_records_missing.db"):
			self.assertEqual(search_records("vexlee", doctypes=["CRM Lead"], suggest=True), [])
		search = RECORD_SEARCHES["CRM Lead"]()
		set_index_complete("CRM Lead", False)
		try:
			frappe.cache.delete_value(search.trigrams_cache_key)
			self.assertEqual(search_records("vexlee", doctypes=["CRM Lead"], suggest=True), [])
		finally:
			set_index_complete("CRM Lead", True)
			frappe.cache.delete_value(search.trigrams_cache_key)


def build_empty_index(search_class):
	search = search_class()
	search.drop_index()
	config = search_class.INDEXABLE_DOCTYPES
	with patch.object(
		search_class,
		"INDEXABLE_DOCTYPES",
		{doctype: {**doctype_config, "filters": NO_RECORDS} for doctype, doctype_config in config.items()},
	):
		search_class().build_index()


def set_index_complete(doctype, is_complete):
	RECORD_SEARCHES[doctype]().sql(
		"UPDATE search_index_progress SET is_complete = ?", (int(is_complete),), commit=True
	)


def found(query, doctype):
	return [row["name"] for row in _search_all(query) if row["doctype"] == doctype]


def make_lead(owner, name, mobile_no, email):
	first_name, _, last_name = name.partition(" ")
	doc = frappe.get_doc(
		{
			"doctype": "CRM Lead",
			"first_name": first_name,
			"last_name": last_name,
			"lead_owner": owner,
			"mobile_no": mobile_no,
			"email": email,
		}
	)
	return doc.insert(ignore_permissions=True).name


def make_organization(name):
	doc = frappe.get_doc({"doctype": "CRM Organization", "organization_name": name})
	return doc.insert(ignore_permissions=True).name
