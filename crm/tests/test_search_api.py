import time
from unittest import TestCase
from unittest.mock import patch

import frappe
from frappe.desk.form import assign_to
from frappe.tests import IntegrationTestCase
from frappe.utils.global_search import sync_value

from crm.api import command_palette
from crm.api import search as search_api
from crm.api.generic_pages import clear_doctype_slugs, get_doctype_slugs
from crm.api.search import search_activity, search_records, ui
from crm.api.search.activity import ACTIVITY_LIMIT
from crm.api.search.palette import DOCTYPE_LIMIT, _get_recent, _upcoming_task, as_match, search_doctypes
from crm.api.search.records import MAX_RECORD_LIMIT, _search_all, _search_other_doctypes
from crm.api.search.ui import (
	get_record_actions,
	get_related_records,
	get_searchable_doctypes,
	save_recent_items,
	search,
)
from crm.create_text_fields import get_cached_create_text_fields, get_create_text_fields
from crm.global_search import get_readable_global_search_doctypes
from crm.palette_recent import RECENT_KEY, RecentItems, merge
from crm.record_search import get_row_fields
from crm.search_sqlite import clear_parent_doctypes_cache
from crm.tests import load_crm_user_test_records
from crm.tests.test_record_api import AgentApiRules, DeprecatedPathRules
from crm.tests.test_search_sqlite import (
	OTHER_SALES_USER,
	SALES_USER,
	CRMSearchForTest,
	add_comment,
	make_deal,
	make_lead,
	make_todo,
	set_site_sidebar_doctypes,
)


class TestCommandPalette(TestCase):
	def setUp(self):
		# The patched frappe.get_list is Frappe's own, which frappe.get_all calls: build the
		# cached slug map now, or a test builds it from the mock and later tests read that.
		clear_doctype_slugs()
		get_doctype_slugs()
		# the mocked get_list stands in for LIKE; the site's record index must not answer instead
		patcher = patch("crm.api.search.records._get_candidates", return_value=None)
		patcher.start()
		self.addCleanup(patcher.stop)

	@patch("crm.api.search.records.frappe.get_list")
	@patch("crm.api.search.records.frappe.has_permission", return_value=True)
	def test_search_returns_matched_fields_by_name_and_as_keywords(self, _has_permission, get_list):
		get_list.side_effect = lambda doctype, **_kwargs: (
			[frappe._dict(name="LEAD-1", lead_name="Jane", organization="Frappe", email=None)]
			if doctype == "CRM Lead"
			else []
		)

		[result] = _search_all("frappe")

		self.assertEqual(
			result,
			{
				"doctype": "CRM Lead",
				"name": "LEAD-1",
				"title": "Jane",
				"lead_name": "Jane",
				"organization": "Frappe",
				"email": None,
				"mobile_no": None,
			},
		)
		self.assertEqual(
			as_match(result),
			{
				"doctype": "CRM Lead",
				"name": "LEAD-1",
				"title": "Jane",
				"route": "Lead",
				"keywords": "LEAD-1 Jane Frappe",
			},
		)

	@patch("crm.api.search.records.frappe.get_list")
	@patch("crm.api.search.records.frappe.has_permission")
	def test_search_skips_doctypes_without_read_permission(self, has_permission, get_list):
		has_permission.side_effect = lambda doctype, _permission: doctype == "CRM Lead"
		get_list.return_value = [frappe._dict(name="LEAD-1", lead_name="Ada")]

		results = _search_all("Ada")

		self.assertEqual([result["doctype"] for result in results], ["CRM Lead"])
		self.assertEqual(get_list.call_count, 1)

	@patch("crm.api.search.records.frappe.get_list")
	@patch("crm.api.search.palette.frappe.has_permission", return_value=True)
	def test_recents_preserve_the_users_order(self, _has_permission, get_list):
		get_list.return_value = [
			frappe._dict(name="LEAD-1", lead_name="First"),
			frappe._dict(name="LEAD-2", lead_name="Second"),
		]

		results = _get_recent({"CRM Lead": ["LEAD-2", "LEAD-1"]})

		self.assertEqual([result["name"] for result in results], ["LEAD-2", "LEAD-1"])

	# the user's saved recent items depend on the site
	@patch("crm.api.search.palette.RecentItems.get", return_value=[])
	@patch("crm.api.search.palette._get_recent")
	@patch("crm.api.search.palette.frappe.parse_json", side_effect=ValueError)
	def test_invalid_recent_payload_is_ignored(self, _parse_json, get_recent, _saved_items):
		get_recent.return_value = []

		result = search(recent_names="not-json")

		self.assertEqual(result["recent"], [])
		get_recent.assert_called_once_with({})


RECORD_KEYS = {"doctype", "name", "title", "route"}
ACTIVITY_KEYS = {
	"source_doctype",
	"source_name",
	"parent_doctype",
	"parent_name",
	"parent_title",
	"title",
	"snippet",
	"route",
	"route_name",
	"hash",
}
UPCOMING_KEYS = {
	"kind",
	"name",
	"title",
	"label",
	"due",
	"route",
	"route_name",
	"reference_doctype",
	"reference_name",
}


class TestCommandPaletteDoctypes(TestCase):
	"""Doctype rows open a list: readable doctypes that open in CRM, best match first."""

	@patch("crm.api.search.palette.get_cached_doctypes_with_read")
	@patch("crm.api.search.palette.get_doctype_slugs")
	def test_lists_readable_doctypes_that_open_in_crm(self, slugs, readable):
		slugs.return_value = {
			"crm-lead": "CRM Lead",
			"lead-source": "Lead Source",
			"misleading": "Misleading",
		}
		readable.return_value = ["CRM Lead", "Lead Source", "Misleading", "FCRM Settings"]

		self.assertEqual(
			search_doctypes("Lead"),
			[{"doctype": "Lead Source"}, {"doctype": "CRM Lead"}, {"doctype": "Misleading"}],
		)

	@patch("crm.api.search.palette.get_cached_doctypes_with_read", return_value=["CRM Lead"])
	@patch("crm.api.search.palette.get_doctype_slugs")
	def test_leaves_out_doctypes_the_user_cannot_read(self, slugs, _readable):
		slugs.return_value = {"crm-lead": "CRM Lead", "crm-deal": "CRM Deal"}

		self.assertEqual(search_doctypes("crm"), [{"doctype": "CRM Lead"}])

	@patch("crm.api.search.palette.get_cached_doctypes_with_read")
	@patch("crm.api.search.palette.get_doctype_slugs")
	def test_caps_the_doctypes(self, slugs, readable):
		names = [f"Item {index:02}" for index in range(DOCTYPE_LIMIT + 3)]
		slugs.return_value = {name.lower(): name for name in names}
		readable.return_value = names

		self.assertEqual(len(search_doctypes("item")), DOCTYPE_LIMIT)

	def test_waits_for_two_characters(self):
		self.assertEqual(search("c")["doctypes"], [])

	@patch("crm.api.search.palette.get_cached_doctypes_with_read")
	def test_skips_the_permission_lookup_when_no_doctype_name_matches(self, readable):
		self.assertEqual(search_doctypes("zzqqxx"), [])
		readable.assert_not_called()

	@patch("crm.api.search.palette.search_doctypes")
	def test_search_can_leave_doctypes_to_the_client(self, search_doctypes):
		self.assertEqual(search("ab", include_activity=False, include_doctypes=False)["doctypes"], [])
		search_doctypes.assert_not_called()

	@patch("crm.api.search.ui.get_cached_doctypes_with_read")
	@patch("crm.api.search.ui.get_doctype_slugs")
	def test_searchable_doctypes_are_the_readable_ones_that_open_in_crm(self, slugs, readable):
		slugs.return_value = {"crm-lead": "CRM Lead", "crm-deal": "CRM Deal", "todo": "ToDo"}
		readable.return_value = ["ToDo", "CRM Lead", "FCRM Settings"]

		self.assertEqual([row["doctype"] for row in get_searchable_doctypes()], ["CRM Lead", "ToDo"])

	@patch("crm.global_search.get_doctypes_for_global_search", return_value=["ToDo"])
	@patch("crm.api.search.ui.get_cached_doctypes_with_read")
	@patch("crm.api.search.ui.get_doctype_slugs")
	def test_searchable_doctypes_say_which_record_search_finds(self, slugs, readable, _settings):
		slugs.return_value = {"crm-lead": "CRM Lead", "todo": "ToDo", "note": "Note"}
		readable.return_value = ["CRM Lead", "ToDo", "Note"]

		rows = {row["doctype"]: row for row in get_searchable_doctypes()}
		self.assertEqual(
			{doctype: row["in_record_search"] for doctype, row in rows.items()},
			{"CRM Lead": True, "ToDo": True, "Note": False},
		)
		self.assertEqual(rows["CRM Lead"]["title_field"], "lead_name")

	@patch("crm.api.search.ui.get_cached_doctypes_with_read", return_value=["CRM Lead", "ToDo"])
	@patch("crm.api.search.ui.get_doctype_slugs")
	def test_searchable_doctypes_say_what_the_user_can_create(self, slugs, _readable):
		slugs.return_value = {"crm-lead": "CRM Lead", "todo": "ToDo"}
		perms = [
			frappe._dict(parent="ToDo", create=1, permlevel=0),
			frappe._dict(parent="CRM Lead", create=0, permlevel=0),
		]
		with patch("crm.api.search.palette.get_valid_perms", return_value=perms):
			rows = {row["doctype"]: row["can_create"] for row in get_searchable_doctypes()}
		self.assertEqual(rows, {"CRM Lead": False, "ToDo": True})


class TestCreateTextFields(IntegrationTestCase):
	"""The field a name typed in the palette fills on a new record of any doctype."""

	def setUp(self):
		# each test's Property Setters go with it; the class rollback comes only at its end
		frappe.db.savepoint("create_text_fields")
		self.addCleanup(frappe.db.rollback, save_point="create_text_fields")

	def test_a_plain_text_title_field_takes_the_text(self):
		self.assertEqual(get_create_text_fields(["Note"]), {"Note": "title"})

	def test_a_link_title_field_takes_nothing(self):
		self.assertEqual(get_create_text_fields(["CRM Deal"]), {"CRM Deal": None})

	def test_the_field_the_name_is_made_from_comes_before_the_title_field(self):
		self.assertEqual(get_create_text_fields(["Role"]), {"Role": "role_name"})
		self.make_property_setter("Role", None, "DocType", "title_field", "home_page")
		self.assertEqual(get_create_text_fields(["Role"]), {"Role": "role_name"})
		self.make_property_setter("Role", "role_name", "DocField", "read_only", "1")
		self.assertEqual(get_create_text_fields(["Role"]), {"Role": "home_page"})

	def test_a_doctype_named_by_prompt_takes_the_name(self):
		self.assertEqual(get_create_text_fields(["User Group"]), {"User Group": "__newname"})

	def test_a_custom_field_set_as_title_takes_the_text(self):
		# db_insert, not insert: a Custom Field's insert alters the table, which commits
		frappe.get_doc(
			{"doctype": "Custom Field", "dt": "ToDo", "fieldname": "palette_headline", "fieldtype": "Data"}
		).db_insert()
		self.make_property_setter("ToDo", None, "DocType", "title_field", "palette_headline")

		self.assertEqual(get_create_text_fields(["ToDo"]), {"ToDo": "palette_headline"})

	def test_a_title_field_made_read_only_takes_nothing(self):
		self.make_property_setter("Note", "title", "DocField", "read_only", "1")

		self.assertEqual(get_create_text_fields(["Note"]), {"Note": None})

	def test_reads_all_doctypes_in_four_queries(self):
		doctypes = sorted(set(get_doctype_slugs().values()))
		with self.assertQueryCount(4):
			get_create_text_fields(doctypes)

	def test_the_cached_fields_follow_the_metadata_version(self):
		# the rollback drops the Property Setter, not the cache built from it
		self.addCleanup(frappe.reset_metadata_version)
		self.assertEqual(get_cached_create_text_fields()["Note"], "title")
		self.make_property_setter("Note", "title", "DocField", "read_only", "1")
		self.assertEqual(get_cached_create_text_fields()["Note"], "title")

		frappe.reset_metadata_version()
		self.assertIsNone(get_cached_create_text_fields()["Note"])

	def make_property_setter(self, doctype, fieldname, doctype_or_field, prop, value):
		frappe.get_doc(
			{
				"doctype": "Property Setter",
				"doc_type": doctype,
				"field_name": fieldname,
				"doctype_or_field": doctype_or_field,
				"property": prop,
				"value": value,
			}
		).db_insert()


class TestCommandPaletteOtherDoctypes(TestCase):
	"""Doctypes outside the sidebar come from Frappe's global search, and open in CRM."""

	@patch("crm.global_search.get_doctypes_for_global_search", return_value=["ToDo", "Note", "Contact"])
	@patch("crm.api.search.records.get_doctype_slugs")
	@patch("crm.api.search.records.search_global_index")
	def test_global_search_finds_records_of_doctypes_that_open_in_crm(
		self, search_global_index, slugs, _settings
	):
		slugs.return_value = {"todo": "ToDo", "note": "Note", "contact": "Contact", "crm-lead": "CRM Lead"}
		search_global_index.return_value = [
			frappe._dict(doctype="ToDo", name="td1", title="Call Ada", content="Description : call ada"),
			frappe._dict(doctype="Note", name="n1", title=None, content="Title : ada ||| Content : notes"),
		]

		results = _search_other_doctypes("ada")
		doctypes = search_global_index.call_args.args[1]
		self.assertIn("ToDo", doctypes)
		# searched directly, so not twice; a single does not open in CRM
		self.assertFalse({"CRM Lead", "Contact", "FCRM Settings"} & set(doctypes))

		self.assertEqual(
			results,
			[
				{"doctype": "ToDo", "name": "td1", "title": "Call Ada", "content": "Description : call ada"},
				{"doctype": "Note", "name": "n1", "title": "n1", "content": "Title : ada   Content : notes"},
			],
		)
		self.assertEqual(
			as_match(results[1]),
			{
				"doctype": "Note",
				"name": "n1",
				"title": "n1",
				"route": None,
				"keywords": "Title : ada   Content : notes",
			},
		)

	def test_upcoming_task_opens_its_parent_record_else_its_own_dialog(self):
		task = frappe._dict(
			name="T-1",
			title="Call",
			status="Todo",
			due_date="2026-12-01 10:00:00",
			all_day=0,
			reference_doctype="ToDo",
			reference_docname="td1",
		)
		row = _upcoming_task(task)
		self.assertEqual(
			set(row),
			{*UPCOMING_KEYS, "all_day"},
		)
		self.assertEqual((row["reference_doctype"], row["reference_name"]), ("ToDo", "td1"))
		# deprecated keys keep their old values
		self.assertEqual((row["route"], row["route_name"]), ("Tasks", None))

		for parent in ({"reference_docname": None}, {"reference_doctype": "FCRM Settings"}):
			row = _upcoming_task(frappe._dict(task, **parent))
			self.assertEqual((row["reference_doctype"], row["reference_name"]), ("CRM Task", task.name))

	@patch("crm.api.search.records.search_global_index")
	def test_global_search_waits_for_three_characters(self, search_global_index):
		self.assertEqual(_search_other_doctypes("ad"), [])
		search_global_index.assert_not_called()


class TestCommandPaletteGlobalSearch(IntegrationTestCase):
	"""Global search hits pass one permission-checked query per doctype, not a load per hit."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		load_crm_user_test_records()

	def setUp(self):
		# a site's Global Search Settings and openable doctypes vary
		self.patch_value("crm.global_search.get_doctypes_for_global_search", ["ToDo"])
		self.patch_value("crm.api.search.records.get_doctype_slugs", {"todo": "ToDo"})
		self.own = self.add_todo(SALES_USER, "palettemarker own")
		self.hidden = self.add_todo("Administrator", "palettemarker hidden")
		frappe.set_user(SALES_USER)
		self.addCleanup(frappe.set_user, "Administrator")

	def patch_value(self, target, value):
		patcher = patch(target, return_value=value)
		patcher.start()
		self.addCleanup(patcher.stop)

	def add_todo(self, allocated_to, description):
		name = (
			frappe.get_doc(
				{
					"doctype": "ToDo",
					"description": description,
					"allocated_to": allocated_to,
					"assigned_by": allocated_to,
				}
			)
			.insert(ignore_permissions=True)
			.name
		)
		# __global_search is not transactional on MariaDB, so the row is written and removed here
		sync_value(
			{
				"doctype": "ToDo",
				"name": name,
				"content": f"Description : {description}",
				"published": 0,
				"title": None,
				"route": None,
			}
		)
		self.addCleanup(frappe.db.delete, "__global_search", {"doctype": "ToDo", "name": name})
		return name

	def test_hits_the_user_cannot_read_are_left_out(self):
		results = _search_other_doctypes("palettemarker")

		self.assertEqual([(row["doctype"], row["name"]) for row in results], [("ToDo", self.own)])
		self.assertEqual(results[0]["title"], "palettemarker own")
		self.assertIn("palettemarker own", results[0]["content"])

	def test_hits_are_checked_with_one_query_per_doctype_without_loading_them(self):
		frappe.set_user("Administrator")
		with (
			patch("crm.global_search.has_permission_hook", return_value=False),
			patch("crm.global_search.frappe.get_list", wraps=frappe.get_list) as get_list,
			patch("frappe.get_lazy_doc") as get_lazy_doc,
		):
			names = {row["name"] for row in _search_other_doctypes("palettemarker")}

		self.assertEqual(names, {self.own, self.hidden})
		self.assertEqual(get_list.call_count, 1)
		get_lazy_doc.assert_not_called()

	def test_a_has_permission_hook_can_hide_a_hit(self):
		frappe.set_user("Administrator")
		with (
			patch("crm.global_search.has_permission_hook", return_value=True),
			patch("crm.global_search.is_hit_readable", side_effect=lambda _doctype, name: name == self.own),
		):
			names = {row["name"] for row in _search_other_doctypes("palettemarker")}

		self.assertEqual(names, {self.own})

	@patch("crm.global_search.get_doctypes_for_global_search", return_value=["Error Log", "Note", "ToDo"])
	def test_only_readable_doctypes_in_global_search_settings_are_searched(self, _settings):
		self.assertEqual(get_readable_global_search_doctypes(["ToDo", "Error Log", "Event"]), ["ToDo"])


class TestCommandPaletteActivity(IntegrationTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		load_crm_user_test_records()
		set_site_sidebar_doctypes("ToDo", "Error Log")
		cls.own_lead = make_lead(SALES_USER)
		cls.other_lead = make_lead(OTHER_SALES_USER)
		cls.converted_lead = make_lead(SALES_USER)
		cls.deal = make_deal(SALES_USER, lead=cls.converted_lead)
		cls.hidden_source_lead = make_lead(OTHER_SALES_USER)
		make_deal(SALES_USER, lead=cls.hidden_source_lead)
		cls.lead_with_hidden_deal = make_lead(SALES_USER)
		make_deal(OTHER_SALES_USER, lead=cls.lead_with_hidden_deal)

		cls.own_comment = add_comment("CRM Lead", cls.own_lead, "ownleadmarker")
		add_comment("CRM Lead", cls.other_lead, "otherleadmarker")
		cls.converted_comment = add_comment("CRM Lead", cls.converted_lead, "convertedmarker")
		add_comment("CRM Lead", cls.lead_with_hidden_deal, "hiddendealmarker")
		add_comment("CRM Lead", cls.hidden_source_lead, "hiddenleadmarker")
		cls.merged_comment = add_comment("CRM Lead", cls.converted_lead, "mergemarker")
		add_comment("CRM Deal", cls.deal, "mergemarker")
		for _index in range(ACTIVITY_LIMIT + 1):
			add_comment("CRM Lead", make_lead(SALES_USER), "capmarker")
		cls.todo = make_todo(SALES_USER)
		cls.todo_comment = add_comment("ToDo", cls.todo, "todomarker")
		add_comment("ToDo", make_todo("Administrator"), "admintodomarker")
		error_log = frappe.get_doc({"doctype": "Error Log", "error": "Search"}).insert(
			ignore_permissions=True
		)
		add_comment("Error Log", error_log.name, "errorlogmarker")

		cls.index = CRMSearchForTest()
		cls.index.drop_index()
		cls.index.build_index()

	@classmethod
	def tearDownClass(cls):
		cls.index.drop_index()
		super().tearDownClass()
		clear_parent_doctypes_cache()

	def setUp(self):
		patcher = patch("crm.api.search.activity.CRMSearch", CRMSearchForTest)
		patcher.start()
		self.addCleanup(patcher.stop)
		frappe.set_user(SALES_USER)
		self.addCleanup(frappe.set_user, "Administrator")

	def activity(self, query):
		return search(query)["activity"]

	def parents(self, query):
		return [(row["parent_doctype"], row["parent_name"]) for row in self.activity(query)]

	def test_comment_on_own_lead_is_returned_with_its_record(self):
		[row] = self.activity("ownleadmarker")

		self.assertEqual(
			row,
			{
				"source_doctype": "Comment",
				"source_name": self.own_comment,
				"parent_doctype": "CRM Lead",
				"parent_name": self.own_lead,
				"parent_title": "Search",
				"title": "",
				"snippet": row["snippet"],
				"route": "Lead",
				"route_name": self.own_lead,
				"hash": self.own_comment,
			},
		)
		self.assertIn("<mark>ownleadmarker</mark>", row["snippet"])

	def test_search_response_contract(self):
		"""Keys and types of crm.api.search.ui.search; route keys are deprecated."""
		result = search("ownleadmarker")
		self.assertEqual(
			set(result), {"matches", "doctypes", "activity", "recent", "recent_items", "upcoming"}
		)
		[row] = result["activity"]
		self.assertEqual(set(row), ACTIVITY_KEYS)
		self.assertTrue(all(isinstance(row[key], str) for key in ACTIVITY_KEYS - {"route_name"}))

		[match] = [m for m in search(self.own_lead)["matches"] if m["name"] == self.own_lead]
		self.assertEqual(set(match), {*RECORD_KEYS, "keywords"})
		self.assertEqual((match["doctype"], match["route"]), ("CRM Lead", "Lead"))

		self.assertIn({"doctype": "CRM Lead"}, search("crm lead")["doctypes"])

		recent = search("", recent_names=frappe.as_json({"CRM Lead": [self.own_lead]}))["recent"]
		self.assertEqual(
			recent, [{"doctype": "CRM Lead", "name": self.own_lead, "title": "Search", "route": "Lead"}]
		)

	def test_recents_of_any_doctype_that_opens_use_its_title_field(self):
		todo = frappe.get_doc({"doctype": "ToDo", "description": "Plan visit"}).insert()

		results = _get_recent({"ToDo": [todo.name], "FCRM Settings": ["FCRM Settings"], "Nope": ["x"]})

		self.assertEqual(
			results, [{"doctype": "ToDo", "name": todo.name, "title": "Plan visit", "route": None}]
		)

	def test_comment_on_a_sidebar_doctype_opens_its_record(self):
		[row] = self.activity("todomarker")

		self.assertEqual(
			(row["parent_doctype"], row["parent_name"], row["source_name"], row["route"]),
			("ToDo", self.todo, self.todo_comment, None),
		)
		with patch("crm.search_sqlite.PREFILTER_LIMIT", 0):
			self.assertEqual(self.parents("todomarker"), [("ToDo", self.todo)])

	def test_comment_on_a_sidebar_doctype_the_user_cannot_read_is_hidden(self):
		self.assertEqual(self.activity("errorlogmarker"), [])
		with patch("crm.search_sqlite.PREFILTER_LIMIT", 0):
			self.assertEqual(self.activity("errorlogmarker"), [])

	def test_comment_on_a_sidebar_record_the_user_cannot_read_is_hidden(self):
		self.assertEqual(self.activity("admintodomarker"), [])
		with patch("crm.search_sqlite.PREFILTER_LIMIT", 0):
			self.assertEqual(self.activity("admintodomarker"), [])

	def test_comment_on_another_users_lead_is_hidden(self):
		self.assertEqual(self.activity("otherleadmarker"), [])

	def test_post_filter_keeps_readable_hits_and_drops_the_rest(self):
		with patch("crm.search_sqlite.PREFILTER_LIMIT", 0):
			self.assertEqual(self.parents("ownleadmarker"), [("CRM Lead", self.own_lead)])
			self.assertEqual(self.parents("convertedmarker"), [("CRM Deal", self.deal)])
			self.assertEqual(self.parents("hiddendealmarker"), [("CRM Lead", self.lead_with_hidden_deal)])
			self.assertEqual(self.activity("otherleadmarker"), [])

	def test_unreadable_lead_comment_is_hidden_even_when_its_deal_is_readable(self):
		self.assertEqual(self.activity("hiddenleadmarker"), [])

	def test_post_filter_hides_unreadable_lead_comment_even_when_its_deal_is_readable(self):
		with patch("crm.search_sqlite.PREFILTER_LIMIT", 0):
			self.assertEqual(self.activity("hiddenleadmarker"), [])

	def test_converted_lead_comment_opens_its_deal(self):
		[row] = self.activity("convertedmarker")

		self.assertEqual((row["parent_doctype"], row["parent_name"]), ("CRM Deal", self.deal))
		self.assertEqual((row["route"], row["parent_title"]), ("Deal", "Search Org"))
		self.assertEqual(row["source_name"], self.converted_comment)

	def test_converted_lead_comment_falls_back_to_the_lead_when_its_deal_is_hidden(self):
		self.assertEqual(self.parents("hiddendealmarker"), [("CRM Lead", self.lead_with_hidden_deal)])

	def test_lead_and_deal_hits_for_the_same_deal_merge(self):
		self.assertEqual(self.parents("mergemarker"), [("CRM Deal", self.deal)])

	def test_activity_is_capped(self):
		self.assertEqual(len(self.activity("capmarker")), ACTIVITY_LIMIT)

	def test_missing_index_returns_no_activity(self):
		with patch.object(CRMSearchForTest, "index_exists", return_value=False):
			result = search("ownleadmarker")

		self.assertEqual(result["activity"], [])

	def test_short_query_skips_the_index(self):
		with patch("crm.api.search.activity.CRMSearch") as crm_search:
			self.assertEqual(search("o")["activity"], [])
			self.assertEqual(search("")["activity"], [])
			# the index matches only whole words under 4 characters
			self.assertEqual(search("ow")["activity"], [])
			self.assertEqual(search_activity("ow"), [])

		crm_search.assert_not_called()

	def test_search_activity_returns_the_activity_rows_on_its_own(self):
		self.assertEqual(search_activity("ownleadmarker"), self.activity("ownleadmarker"))

	def test_search_activity_is_a_get_read(self):
		self.assertEqual(frappe.allowed_http_methods_for_whitelisted_func[search_activity], ("GET", "QUERY"))

	def test_records_can_skip_the_activity_index(self):
		with patch("crm.api.search.activity.CRMSearch") as crm_search:
			self.assertEqual(search("ownleadmarker", include_activity=False)["activity"], [])
			self.assertEqual(search_activity("o"), [])

		crm_search.assert_not_called()


class TestSearchRecords(IntegrationTestCase):
	"""search_records: the typed record search an agent and the palette share."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		load_crm_user_test_records()
		# oldest first: rows come newest first
		cls.own_leads = [
			make_named_lead(SALES_USER, f"Zarvelquint Own{index}", f"+91 77341 0000{index}")
			for index in range(3)
		]
		cls.other_lead = make_named_lead(OTHER_SALES_USER, "Zarvelquint Other", None)
		cls.organization = (
			frappe.get_doc({"doctype": "CRM Organization", "organization_name": "Zarvelquint Mills"})
			.insert(ignore_permissions=True)
			.name
		)

	def setUp(self):
		# LIKE, not the site's record index; the global search index holds no test text
		for target, value in [
			("crm.api.search.records._get_candidates", None),
			("crm.api.search.records.search_global_index", []),
		]:
			patcher = patch(target, return_value=value)
			patcher.start()
			self.addCleanup(patcher.stop)

	def names(self, rows, doctype="CRM Lead"):
		return [row["name"] for row in rows if row["doctype"] == doctype]

	def test_rows_hold_the_searched_fields_by_field_name(self):
		[lead] = search_records("zarvelquint own2")
		self.assertEqual(
			lead,
			{
				"doctype": "CRM Lead",
				"name": self.own_leads[2],
				"title": "Zarvelquint Own2",
				"lead_name": "Zarvelquint Own2",
				"organization": None,
				"email": None,
				"mobile_no": "+91 77341 00002",
			},
		)
		[organization] = search_records("zarvelquint mills")
		self.assertEqual(set(organization), {"doctype", "name", "title", "organization_name", "website"})

	def test_a_contact_row_holds_its_organization(self):
		contact = make_contact("Quorvanthe", "Pell", self.organization)
		[row] = search_records("quorvanthe", doctypes=["Contact"])
		self.assertEqual((row["name"], row["company_name"]), (contact, self.organization))

	def test_a_phone_fragment_finds_the_lead(self):
		self.assertEqual(self.names(search_records("77341 00001")), [self.own_leads[1]])

	def test_doctypes_narrow_the_search(self):
		self.assertEqual(
			{row["doctype"] for row in search_records("zarvelquint")}, {"CRM Lead", "CRM Organization"}
		)
		rows = search_records("zarvelquint", doctypes=["CRM Organization"])
		self.assertEqual([row["name"] for row in rows], [self.organization])

	def test_a_doctype_that_does_not_open_in_crm_raises(self):
		for doctype in ["No Such Doctype", "FCRM Settings"]:
			with self.subTest(doctype=doctype), self.assertRaises(frappe.DoesNotExistError):
				search_records("zarvelquint", doctypes=[doctype])

	@patch("crm.api.search.records.get_doctype_slug", return_value="error-log")
	@patch("crm.api.search.records.get_doctype_slugs", return_value={"error-log": "Error Log"})
	@patch("crm.global_search.get_doctypes_for_global_search", return_value=["Error Log"])
	def test_a_doctype_the_user_cannot_read_gives_no_rows(self, _settings, _slugs, _slug):
		hit = frappe._dict(doctype="Error Log", name="e1", title="e1", content="zarvelquint")
		with patch(
			"crm.api.search.records.search_global_index",
			side_effect=lambda _text, doctypes, _limit: [hit] if "Error Log" in doctypes else [],
		):
			self.assertEqual(len(search_records("zarvelquint", doctypes=["Error Log"])), 1)
			frappe.set_user(SALES_USER)
			self.addCleanup(frappe.set_user, "Administrator")
			self.assertEqual(search_records("zarvelquint", doctypes=["Error Log"]), [])

	def test_limit_is_per_doctype_and_clamped(self):
		rows = search_records("zarvelquint", limit=2)
		self.assertEqual(self.names(rows), [self.other_lead, self.own_leads[2]])
		self.assertEqual(self.names(rows, "CRM Organization"), [self.organization])
		with patch("crm.api.search.records.frappe.get_list", return_value=[]) as get_list:
			search_records("zarvelquint", doctypes=["CRM Lead"], limit=500)
			self.assertEqual(get_list.call_args.kwargs["limit_page_length"], MAX_RECORD_LIMIT)
			search_records("zarvelquint", doctypes=["CRM Lead"], limit=0)
			self.assertEqual(get_list.call_args.kwargs["limit_page_length"], 1)

	def test_under_two_characters_returns_nothing(self):
		self.assertEqual(search_records("z"), [])
		self.assertEqual(search_records("  "), [])

	def test_records_the_user_cannot_read_are_left_out(self):
		frappe.set_user(SALES_USER)
		self.addCleanup(frappe.set_user, "Administrator")
		self.assertEqual(self.names(search_records("zarvelquint")), self.own_leads[::-1])

	def test_search_matches_are_the_same_records(self):
		for query in ["zarvelquint", "77341", "Own1"]:
			with self.subTest(query=query):
				matches = search(query, include_activity=False)["matches"]
				rows = search_records(query)
				self.assertEqual(
					[(row["doctype"], row["name"], row["title"]) for row in matches],
					[(row["doctype"], row["name"], row["title"]) for row in rows],
				)
				self.assertEqual(matches, [as_match(row) for row in rows])

	@patch("crm.api.search.records.get_doctype_slug", return_value="todo")
	@patch("crm.api.search.records.get_doctype_slugs", return_value={"todo": "ToDo", "note": "Note"})
	@patch("crm.global_search.get_doctypes_for_global_search", return_value=["ToDo", "Note"])
	def test_other_doctype_rows_cut_their_content_around_the_match(self, _settings, _slugs, _slug):
		content = "Description : " + "filler words " * 40 + "the zarvelquint renewal" + " tail" * 40
		hit = frappe._dict(doctype="ToDo", name="td1", title="Renewal", content=content)
		with patch("crm.api.search.records.search_global_index", return_value=[hit]) as index:
			[row] = search_records("zarvelquint", doctypes=["ToDo"])
			self.assertEqual(index.call_args.args[1], ["ToDo"])

		self.assertEqual(set(row), {"doctype", "name", "title", "content"})
		self.assertLessEqual(len(row["content"]), 200)
		self.assertIn("the zarvelquint renewal", row["content"])
		# search keeps the whole text for older clients
		with patch("crm.api.search.records.search_global_index", return_value=[hit]):
			[match] = search("zarvelquint", include_activity=False)["matches"][-1:]
		self.assertEqual(match["keywords"], content)

	def test_search_records_is_a_read_only_read(self):
		self.assertTrue(search_records.read_only)


def make_named_lead(owner, name, mobile_no):
	first_name, _, last_name = name.partition(" ")
	doc = frappe.get_doc(
		{
			"doctype": "CRM Lead",
			"first_name": first_name,
			"last_name": last_name,
			"lead_owner": owner,
			"mobile_no": mobile_no,
		}
	)
	return doc.insert(ignore_permissions=True).name


class TestSearchApiRules(AgentApiRules, IntegrationTestCase):
	api_module = search_api
	methods = frozenset({"search_records", "search_activity"})
	reads = frozenset({"search_activity"})
	# a list of doctypes does not fit a query string
	reads_with_post = frozenset({"search_records"})

	def test_search_records_contract(self):
		load_crm_user_test_records()
		lead = make_named_lead(SALES_USER, "Quillotrine Contract", "+91 70000 11111")
		with patch("crm.api.search.records._get_candidates", return_value=None):
			[row] = search_records("quillotrine contract", doctypes=["CRM Lead"])
		self.assertEqual(
			set(row), {"doctype", "name", "title", "lead_name", "organization", "email", "mobile_no"}
		)
		self.assertEqual((row["doctype"], row["name"]), ("CRM Lead", lead))
		self.assertTrue(all(isinstance(row[key], str) for key in ["doctype", "name", "title", "mobile_no"]))


class TestCommandPaletteDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = command_palette
	moved = frozenset({"search"})

	def test_the_old_search_path_returns_the_same_response(self):
		self.assertEqual(command_palette.search(""), search(""))


class TestSearchUiRules(AgentApiRules, IntegrationTestCase):
	api_module = ui
	methods = frozenset(
		{
			"search",
			"get_searchable_doctypes",
			"save_recent_items",
			"get_record_actions",
			"get_related_records",
		}
	)
	reads = frozenset({"get_searchable_doctypes", "get_record_actions", "get_related_records"})
	# the released client posts `search`
	reads_with_post = frozenset({"search"})

	def test_record_actions_contract(self):
		load_crm_user_test_records()
		lead = make_named_lead(SALES_USER, "Quillotrine Actions", "+91 70000 22222")
		frappe.db.set_value("CRM Lead", lead, "email", "quillotrine@example.com")
		assign_to.add({"assign_to": [SALES_USER], "doctype": "CRM Lead", "name": lead})

		actions = get_record_actions("CRM Lead", lead)

		self.assertEqual(
			set(actions), {"status", "statuses", "emails", "phones", "_assign", "can_write", "can_email"}
		)
		self.assertEqual(actions["emails"], {"email": "quillotrine@example.com"})
		self.assertEqual(actions["phones"], {"mobile_no": "+91 70000 22222"})
		self.assertEqual(actions["_assign"], [SALES_USER])
		self.assertTrue(actions["can_write"] and actions["can_email"])
		names = [status["name"] for status in actions["statuses"]]
		self.assertIn(actions["status"], names)
		self.assertLessEqual(len(names), 50)
		self.assertTrue(all(set(status) == {"name", "color"} for status in actions["statuses"]))

	def test_record_actions_offer_no_status_to_a_user_who_may_not_write(self):
		lead = make_named_lead("Administrator", "Quillotrine Reader", "+91 70000 33333")

		def read_only(doctype, ptype="read", *args, **kwargs):
			return ptype != "write"

		with patch("crm.record_actions.frappe.has_permission", side_effect=read_only):
			actions = get_record_actions("CRM Lead", lead)
		self.assertEqual(actions["statuses"], [])
		self.assertFalse(actions["can_write"])
		self.assertEqual(actions["status"], frappe.db.get_value("CRM Lead", lead, "status"))

	def test_record_actions_refuse_a_record_the_user_cannot_read(self):
		with patch("crm.record_actions.frappe.get_list", return_value=[]):
			with self.assertRaises(frappe.DoesNotExistError):
				get_record_actions("CRM Lead", "no-such-lead")

	def test_record_actions_list_a_select_status_and_none_for_a_read_only_one(self):
		contact = frappe.get_doc({"doctype": "Contact", "first_name": "Quillotrine"}).insert(
			ignore_permissions=True
		)
		actions = get_record_actions("Contact", contact.name)
		options = frappe.get_meta("Contact").get_field("status").options.split("\n")
		self.assertEqual([status["name"] for status in actions["statuses"]], options)
		self.assertTrue(all(status["color"] is None for status in actions["statuses"]))
		read_only = frappe._dict(fieldtype="Select", options="Open", read_only=1)
		with patch("crm.record_actions.frappe.model.meta.Meta.get_field", return_value=read_only):
			self.assertEqual(get_record_actions("Contact", contact.name)["statuses"], [])

	def test_record_actions_is_a_read(self):
		lead = make_named_lead("Administrator", "Quillotrine Write Check", "+91 70000 44444")
		writes = frappe.db.transaction_writes
		get_record_actions("CRM Lead", lead)
		self.assertEqual(frappe.db.transaction_writes, writes)

	def test_searchable_doctypes_contract(self):
		rows = get_searchable_doctypes()
		self.assertIn(
			{
				"doctype": "CRM Lead",
				"title_field": "lead_name",
				"in_record_search": True,
				"can_create": True,
				"create_text_field": "lead_name",
			},
			rows,
		)
		keys = {"doctype", "title_field", "in_record_search", "can_create", "create_text_field"}
		self.assertTrue(all(set(row) == keys for row in rows))


NOW = int(time.time() * 1000)


class TestRelatedRecords(IntegrationTestCase):
	"""get_related_records: the records a record page ranks first in the palette."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		load_crm_user_test_records()
		cls.organization = (
			frappe.get_doc({"doctype": "CRM Organization", "organization_name": "Pellucid Looms"})
			.insert(ignore_permissions=True)
			.name
		)
		cls.contact = make_contact("Rahul", "Pellucid", cls.organization)
		cls.other_contact = make_contact("Rahul", "Elsewhere", None)
		cls.lead = make_named_lead(SALES_USER, "Pellucid Lead", None)
		cls.deal = make_related_deal(SALES_USER, cls.organization, cls.lead, [cls.contact])
		cls.other_deal = make_related_deal(OTHER_SALES_USER, cls.organization, None, [])

	def related(self, doctype, name):
		return {(row["doctype"], row["name"]) for row in get_related_records(doctype, name)}

	def test_a_deal_lists_its_contacts_organization_and_lead(self):
		self.assertEqual(
			self.related("CRM Deal", self.deal),
			{("Contact", self.contact), ("CRM Organization", self.organization), ("CRM Lead", self.lead)},
		)
		self.assertEqual(self.related("CRM Deal", self.other_deal), {("CRM Organization", self.organization)})

	def test_the_other_record_pages_list_their_ties(self):
		self.assertEqual(self.related("CRM Lead", self.lead), {("CRM Deal", self.deal)})
		self.assertEqual(
			self.related("Contact", self.contact),
			{("CRM Deal", self.deal), ("CRM Organization", self.organization)},
		)
		self.assertEqual(
			self.related("CRM Organization", self.organization),
			{("Contact", self.contact), ("CRM Deal", self.deal), ("CRM Deal", self.other_deal)},
		)
		self.assertEqual(get_related_records("FCRM Note", "anything"), [])

	def test_rows_have_the_search_records_shape(self):
		rows = {row["doctype"]: row for row in get_related_records("CRM Deal", self.deal)}
		for doctype, row in rows.items():
			with self.subTest(doctype=doctype):
				self.assertEqual(set(row), {"doctype", "name", "title", *get_row_fields(doctype)})
		self.assertEqual(rows["Contact"]["title"], "Rahul Pellucid")

	def test_only_readable_records_are_listed(self):
		frappe.set_user(SALES_USER)
		self.addCleanup(frappe.set_user, "Administrator")
		self.assertNotIn(("CRM Deal", self.other_deal), self.related("CRM Organization", self.organization))
		with self.assertRaises(frappe.DoesNotExistError):
			get_related_records("CRM Deal", self.other_deal)

	def test_is_a_get_read(self):
		self.assertEqual(
			frappe.allowed_http_methods_for_whitelisted_func[get_related_records], ("GET", "QUERY")
		)


def make_contact(first_name, last_name, organization):
	doc = frappe.get_doc(
		{
			"doctype": "Contact",
			"first_name": first_name,
			"last_name": last_name,
			"company_name": organization,
		}
	)
	return doc.insert(ignore_permissions=True).name


def make_related_deal(owner, organization, lead, contacts):
	doc = frappe.get_doc(
		{
			"doctype": "CRM Deal",
			"deal_owner": owner,
			"organization": organization,
			"lead": lead,
			"contacts": [{"contact": contact} for contact in contacts],
		}
	)
	doc.flags.ignore_mandatory = True
	return doc.insert(ignore_permissions=True).name


class TestRecentItemsMerge(TestCase):
	def test_newest_first_each_item_once_five_in_all(self):
		phone = [
			{"command": "create-lead", "used_at": NOW - 1},
			{"doctype": "CRM Lead", "name": "L-1", "used_at": NOW - 5},
		]
		laptop = [
			{"doctype": "CRM Lead", "name": "L-1", "used_at": NOW - 2},
			*({"command": f"c-{i}", "used_at": NOW - 10 - i} for i in range(5)),
		]

		merged = merge(phone, laptop)

		self.assertEqual(
			merged,
			[
				{"command": "create-lead", "used_at": NOW - 1},
				{"doctype": "CRM Lead", "name": "L-1", "used_at": NOW - 2},
				{"command": "c-0", "used_at": NOW - 10},
				{"command": "c-1", "used_at": NOW - 11},
				{"command": "c-2", "used_at": NOW - 12},
			],
		)

	def test_items_are_checked_and_reduced_to_known_keys(self):
		self.assertEqual(
			RecentItems.clean({"command": "theme-dark", "used_at": NOW, "title": "<b>x</b>"}),
			{"command": "theme-dark", "used_at": NOW},
		)
		bad = [
			"not an object",
			{"command": "x" * 141, "used_at": NOW},
			{"command": "line\nbreak", "used_at": NOW},
			{"command": "", "doctype": None, "used_at": NOW},
			{"command": "x", "used_at": "soon"},
			{"command": "x", "used_at": NOW + 2 * 24 * 60 * 60 * 1000},
			{"doctype": "CRM Lead", "name": 5, "used_at": NOW},
		]
		for item in bad:
			with self.subTest(item=item), self.assertRaises(frappe.ValidationError):
				RecentItems.clean(item)
		with self.assertRaises(frappe.ValidationError):
			RecentItems.check_list([{"command": "x", "used_at": NOW}] * 6)


class TestRecentItems(IntegrationTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		load_crm_user_test_records()
		cls.lead = make_lead(SALES_USER)
		cls.hidden = make_lead(OTHER_SALES_USER)

	def setUp(self):
		frappe.set_user(SALES_USER)
		self.addCleanup(frappe.set_user, "Administrator")
		frappe.defaults.clear_user_default(RECENT_KEY, SALES_USER)

	def test_two_devices_keep_each_others_items(self):
		save_recent_items([{"command": "create-lead", "used_at": NOW - 10}])
		saved = save_recent_items(
			[
				{"doctype": "CRM Lead", "name": self.lead, "used_at": NOW - 5},
				{"doctype": "No Such Doctype", "name": "x", "used_at": NOW - 1},
			]
		)

		self.assertEqual(
			saved,
			[
				{"doctype": "CRM Lead", "name": self.lead, "used_at": NOW - 5},
				{"command": "create-lead", "used_at": NOW - 10},
			],
		)

	def test_search_returns_saved_items_with_titles_and_drops_unreadable_records(self):
		save_recent_items(
			[
				{"doctype": "CRM Lead", "name": self.hidden, "used_at": NOW - 1},
				{"doctype": "CRM Lead", "name": self.lead, "used_at": NOW - 2},
				{"command": "user-menu-theme-dark", "used_at": NOW - 3},
			]
		)

		result = search("")

		self.assertEqual(
			result["recent_items"],
			[
				{"doctype": "CRM Lead", "name": self.lead, "used_at": NOW - 2},
				{"command": "user-menu-theme-dark", "used_at": NOW - 3},
			],
		)
		self.assertEqual([row["name"] for row in result["recent"]], [self.lead])
		self.assertEqual(search("re")["recent_items"], [])

	def test_saved_items_are_per_user(self):
		save_recent_items([{"command": "create-deal", "used_at": NOW}])
		frappe.set_user(OTHER_SALES_USER)
		self.assertEqual(search("")["recent_items"], [])
