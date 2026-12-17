from unittest.mock import patch

import frappe
from frappe.model.document import get_controller
from frappe.model.meta import Meta
from frappe.tests import IntegrationTestCase

from crm.api import doc
from crm.api import lists as list_api
from crm.api.lists import fields as list_fields
from crm.api.lists import get_views
from crm.api.lists import ui as list_ui
from crm.api.lists.defaults import MetaListDefaults
from crm.fcrm.doctype.crm_deal.test_crm_deal import create_test_deal
from crm.fcrm.doctype.crm_form_script.crm_form_script import get_form_script
from crm.fcrm.doctype.crm_view_settings.site_defaults import SITE_DEFAULT_COLUMNS, create_site_default_views
from crm.tests import load_crm_user_test_records
from crm.tests.test_record_api import AgentApiRules
from crm.tests.test_search_sqlite import SALES_USER

REPLACED = {
	"get_data": "crm.api.lists.get_list_view",
	"sort_options": "crm.api.lists.ui.get_list_controls",
	"get_filterable_fields": "crm.api.lists.ui.get_list_controls",
	"get_group_by_fields": "crm.api.lists.ui.get_list_controls",
	"get_quick_filters": "crm.api.lists.ui.get_list_controls",
	"update_quick_filters": "crm.api.lists.set_quick_filters",
	"get_fields": "crm.api.lists.ui.get_fields",
}
BUILT_IN = ("CRM Lead", "CRM Deal", "CRM Organization", "Contact", "CRM Task", "FCRM Note", "CRM Call Log")
KANBAN = ("CRM Lead", "CRM Deal", "CRM Task")
COUNT_LIMIT_FILTERS = {"description": ["like", "Count limit test%"]}
READS_WITH_POST = frozenset({"get_list_view", "get_kanban_view"})


class TestListApiRules(AgentApiRules, IntegrationTestCase):
	api_module = list_api
	methods = READS_WITH_POST | {
		"get_breakdown",
		"get_views",
		"set_quick_filters",
		"set_default_columns",
		"save_view",
		"delete_view",
		"set_default_view",
	}
	# get_breakdown needs group_by, so test_reads_do_not_write leaves it to test_breakdown
	reads = frozenset({"get_breakdown", "get_views"})
	reads_with_post = READS_WITH_POST

	def test_reads_do_not_write(self):
		frappe.set_user("Administrator")
		writes = frappe.db.transaction_writes
		for name in sorted(READS_WITH_POST | {"get_views"}):
			getattr(list_api, name)("CRM Lead")
		self.assertEqual(frappe.db.transaction_writes, writes)


class TestListUiRules(AgentApiRules, IntegrationTestCase):
	api_module = list_ui
	methods = frozenset({"get_list_controls", "get_fields", "fetch_and_update_kanban_columns"})
	reads = frozenset({"get_list_controls", "get_fields"})

	def test_reads_do_not_write(self):
		frappe.set_user("Administrator")
		writes = frappe.db.transaction_writes
		list_ui.get_list_controls("CRM Lead")
		list_ui.get_fields("CRM Lead")
		self.assertEqual(frappe.db.transaction_writes, writes)


class TestListControls(IntegrationTestCase):
	"""get_list_controls answers a list page's setup in one request, with lean rows."""

	def setUp(self):
		frappe.set_user("Administrator")

	def test_controls_have_lean_field_rows(self):
		controls = list_ui.get_list_controls("CRM Deal")

		self.assertEqual(
			set(controls),
			{"sort_fields", "filter_fields", "group_by_fields", "quick_filters", "list_scripts"},
		)
		self.assertEqual(set(controls["sort_fields"][0]), {"fieldname", "label"})
		self.assertEqual(set(controls["group_by_fields"][0]), {"fieldname", "label"})
		self.assertEqual(
			set(controls["filter_fields"][0]), {"fieldname", "label", "fieldtype", "options", "is_tree"}
		)
		fieldnames = [f["fieldname"] for f in controls["group_by_fields"]]
		self.assertEqual(len(fieldnames), len(set(fieldnames)))

	def test_quick_filters_are_the_saved_fieldnames_or_none(self):
		frappe.db.delete("CRM Global Settings", {"dt": "CRM Deal", "type": "Quick Filters"})
		self.assertIsNone(list_ui.get_list_controls("CRM Deal")["quick_filters"])

		list_api.set_quick_filters("CRM Deal", ["status", "name"])

		self.assertEqual(list_ui.get_list_controls("CRM Deal")["quick_filters"], ["status", "name"])

	def test_list_scripts_are_the_enabled_list_and_kanban_rows_in_run_order(self):
		frappe.db.delete("CRM Form Script", {"dt": "CRM Deal", "view": ["in", ["List", "Kanban", "Form"]]})
		rows = (
			("Late", 2, 1, "List"),
			("Early", 1, 1, "List"),
			("Off", 0, 0, "List"),
			("Board", 3, 1, "Kanban"),
		)
		for name, priority, enabled, view in (*rows, ("Form", 0, 1, "Form")):
			# db_insert: a Kanban row must pass the page script checker
			frappe.get_doc(
				doctype="CRM Form Script",
				name=f"Controls {name}",
				dt="CRM Deal",
				view=view,
				enabled=enabled,
				priority=priority,
				script="function setupList() { return {} }",
				creation=frappe.utils.now(),
				modified=frappe.utils.now(),
			).db_insert()

		rows = list_ui.get_list_controls("CRM Deal")["list_scripts"]

		self.assertEqual([row["name"] for row in rows], ["Controls Early", "Controls Late", "Controls Board"])
		self.assertEqual(set(rows[0]), {"name", "view", "script", "is_standard", "priority", "creation"})

	def test_controls_and_fields_need_read_permission(self):
		frappe.set_user("Guest")
		with self.assertRaises(frappe.PermissionError):
			list_ui.get_list_controls("CRM Deal")
		with self.assertRaises(frappe.PermissionError):
			list_ui.get_fields("CRM Deal")

	def test_get_fields_returns_lean_settable_rows_and_the_old_path_full_rows(self):
		lean = list_ui.get_fields("CRM Deal")
		full = doc.get_fields("CRM Deal")

		self.assertEqual(set(lean[0]), {"fieldname", "label", "fieldtype", "options"})
		settable = [f.fieldname for f in full if not f.hidden and not f.read_only]
		self.assertEqual([f["fieldname"] for f in lean], settable)
		self.assertLess(len(lean), len(full))
		self.assertIn("reqd", full[0].as_dict())


class TestDeprecatedListMethods(IntegrationTestCase):
	"""The old crm.api.doc list paths point to their replacements and keep their responses.

	TestDocDeprecatedPaths in test_record_api runs DeprecatedPathRules on crm.api.doc.
	"""

	def setUp(self):
		frappe.set_user("Administrator")

	def test_old_paths_name_their_replacement(self):
		for old, replacement in REPLACED.items():
			fn = getattr(doc, old)
			self.assertEqual(fn.replaced_by, replacement, old)

	def test_old_field_paths_keep_their_responses(self):
		self.assertEqual(doc.sort_options("CRM Deal"), list_fields.get_sort_fields("CRM Deal"))
		self.assertEqual(doc.get_filterable_fields("CRM Deal"), list_fields.get_filter_fields("CRM Deal"))
		self.assertEqual(doc.get_group_by_fields("CRM Deal"), list_fields.get_group_by_fields("CRM Deal"))
		self.assertIn("value", doc.sort_options("CRM Deal")[0])

	def test_old_update_quick_filters_still_accepts_json_text(self):
		frappe.db.delete("CRM Global Settings", {"dt": "CRM Deal", "type": "Quick Filters"})

		doc.update_quick_filters('["name", "status"]', "[]", "CRM Deal")

		filters = doc.get_quick_filters("CRM Deal", cached=False)
		self.assertEqual([f["fieldname"] for f in filters], ["name", "status"])
		self.assertTrue(frappe.get_meta("CRM Deal", cached=False).get_field("status").in_standard_filter)

	def test_set_quick_filters_drops_the_old_standard_filters(self):
		frappe.db.delete("CRM Global Settings", {"dt": "CRM Deal", "type": "Quick Filters"})
		list_api.set_quick_filters("CRM Deal", ["status"])

		list_api.set_quick_filters("CRM Deal", ["deal_owner"])

		meta = frappe.get_meta("CRM Deal", cached=False)
		self.assertFalse(meta.get_field("status").in_standard_filter)
		self.assertTrue(meta.get_field("deal_owner").in_standard_filter)

	def test_set_quick_filters_rejects_unknown_fields(self):
		with self.assertRaises(frappe.ValidationError):
			list_api.set_quick_filters("CRM Deal", ["no_such_field"])

	def test_set_quick_filters_needs_a_manager(self):
		frappe.set_user("crm.user1@example.com")
		with self.assertRaises(frappe.PermissionError):
			list_api.set_quick_filters("CRM Deal", ["status"])


class TestListViewCountLimit(IntegrationTestCase):
	"""count_limit stops the total at the limit and says so in total_capped."""

	def setUp(self):
		load_crm_user_test_records()
		frappe.set_user("Administrator")
		self.addCleanup(frappe.set_user, "Administrator")
		self.names = [
			frappe.get_doc(doctype="ToDo", description=f"Count limit test {i}").insert().name
			for i in range(3)
		]

	def tearDown(self):
		frappe.db.rollback()

	def get_total(self, count_limit):
		result = list_api.get_list_view("ToDo", filters=COUNT_LIMIT_FILTERS, count_limit=count_limit)
		return result["total"], result["total_capped"]

	def test_count_stops_at_the_limit(self):
		self.assertEqual(self.get_total(2), (2, True))

	def test_count_under_or_at_the_limit_is_exact(self):
		self.assertEqual(self.get_total(3), (3, False))
		self.assertEqual(self.get_total(1000), (3, False))

	def test_no_limit_counts_every_record(self):
		self.assertEqual(self.get_total(0), (3, False))
		self.assertEqual(list_api.get_list_view("ToDo", filters=COUNT_LIMIT_FILTERS)["total"], 3)

	def test_capped_count_skips_records_the_user_cannot_read(self):
		frappe.set_user(SALES_USER)
		frappe.get_doc(doctype="ToDo", description="Count limit test own").insert()

		self.assertEqual(self.get_total(1), (1, False))

	def test_capped_count_goes_through_the_get_list_hook(self):
		def keep_two(query):
			return query.where(frappe.qb.DocType("ToDo").name.isin(self.names[:2]))

		with patch.object(get_controller("ToDo"), "get_list", staticmethod(keep_two), create=True):
			self.assertEqual(self.get_total(2), (2, False))


class TestListViewCommentCount(IntegrationTestCase):
	"""A Comments column gives each record its comment count."""

	def tearDown(self):
		frappe.db.rollback()

	def test_comments_column_gives_comment_count(self):
		todo = frappe.get_doc(doctype="ToDo", description="Comment count test").insert()
		todo.add_comment("Comment", "first")
		todo.add_comment("Comment", "second")
		result = list_api.get_list_view(
			"ToDo",
			filters={"name": todo.name},
			columns=[
				{"key": "description", "label": "Description"},
				{"key": "_comments", "label": "Comments"},
			],
		)
		self.assertEqual(result["records"][0]["_comment_count"], 2)


class TestBuiltInDoctypes(IntegrationTestCase):
	"""Built-in doctypes get from the new methods what get_data returns, and get_data keeps its rules."""

	def setUp(self):
		frappe.set_user("Administrator")
		frappe.db.delete("CRM View Settings", {"is_standard": 1, "user": "Administrator"})
		create_site_default_views()
		create_test_deal(organization="List View API Org")

	def test_list_view_matches_get_data(self):
		for doctype in BUILT_IN:
			old = get_data(doctype, "list")
			new = list_api.get_list_view(doctype, filters={}, order_by="modified desc")

			default_keys = [c["key"] for c in SITE_DEFAULT_COLUMNS[doctype]]
			self.assertEqual([c["key"] for c in old["columns"]], default_keys, doctype)
			self.assertEqual(new["columns"], [lean(c) for c in old["columns"]], doctype)
			self.assertEqual(new["records"], old["data"], doctype)
			self.assertEqual(new["total"], old["total_count"], doctype)

	def test_group_by_view_matches_get_data(self):
		for doctype in BUILT_IN:
			old = get_data(doctype, "group_by", group_by_field="owner")
			new = list_api.get_list_view(
				doctype, filters={}, order_by="modified desc", view_type="group_by", group_by_field="owner"
			)
			self.assertEqual(new["records"], old["data"], doctype)
			self.assertEqual(new["view"]["group_by_field"], "owner", doctype)

	def test_kanban_view_matches_get_data(self):
		for doctype in KANBAN:
			old = get_data(doctype, "kanban", column_field="status")
			new = list_api.get_kanban_view(doctype, filters={}, order_by="modified desc")

			self.assertEqual(new["view"]["column_field"], "status", doctype)
			self.assertEqual(new["view"]["title_field"], old["title_field"], doctype)
			self.assertEqual(new["view"]["card_fields"], old["kanban_fields"], doctype)
			self.assertEqual([c["name"] for c in new["columns"]], [c["column"]["name"] for c in old["data"]])
			self.assertEqual([c["records"] for c in new["columns"]], [c["data"] for c in old["data"]])

	def test_standard_view_row_comes_before_the_site_default(self):
		frappe.get_doc(
			doctype="CRM View Settings",
			label="My deals",
			dt="CRM Deal",
			user="Administrator",
			type="list",
			is_standard=1,
			columns='[{"key": "organization", "label": "Organization", "type": "Link", "width": "10rem"}]',
			rows='["name", "organization"]',
		).insert()

		old = get_data("CRM Deal", "list")
		new = list_api.get_list_view("CRM Deal", filters={}, order_by="modified desc")

		self.assertFalse(old["is_default"])
		self.assertEqual([c["key"] for c in old["columns"]], ["organization"])
		self.assertEqual(new["columns"], [lean(c) for c in old["columns"]])

	def test_custom_view_with_default_columns_is_default(self):
		view = frappe.get_doc(
			doctype="CRM View Settings", label="Defaults", dt="CRM Deal", type="list", load_default_columns=1
		).insert()
		columns = frappe.as_json([{"key": "status", "label": "Status", "type": "Link", "width": "8rem"}])

		old = get_data("CRM Deal", "list", custom_view_name=view.name, columns=columns, rows='["name"]')

		self.assertEqual(old["is_default"], 1)

	def test_kanban_column_order_and_deleted_columns(self):
		statuses = frappe.get_all("CRM Deal Status", pluck="name", order_by="position asc")[:2]
		deals = [create_test_deal(organization=f"Kanban Order Org {i}", status=statuses[0]) for i in range(2)]
		kanban_columns = [
			{"name": statuses[0], "order": [deals[0].name, deals[1].name]},
			{"name": statuses[1], "delete": True},
		]

		old = get_data(
			"CRM Deal", "kanban", column_field="status", kanban_columns=frappe.as_json(kanban_columns)
		)

		first, deleted = old["data"]
		self.assertEqual([d["name"] for d in first["data"][:2]], [deals[0].name, deals[1].name])
		self.assertEqual(deleted["data"], [])
		self.assertNotIn("count", deleted["column"])

	def test_group_by_link_options_follow_the_sort(self):
		orgs = ["Group Sort Org A", "Group Sort Org B"]
		for org in orgs:
			create_test_deal(organization=org)

		old = doc.get_data(
			doctype="CRM Deal",
			filters={"organization": ["in", orgs]},
			order_by="organization desc",
			view={"view_type": "group_by", "group_by_field": "organization"},
		)

		self.assertEqual(old["group_by_field"]["options"], list(reversed(orgs)))

	def test_list_view_adds_extra_fields_to_the_defaults(self):
		result = list_api.get_list_view("CRM Deal", fields=["probability"])

		default_keys = [c["key"] for c in SITE_DEFAULT_COLUMNS["CRM Deal"]]
		self.assertEqual([c["key"] for c in result["columns"]], default_keys)
		self.assertIn("probability", result["records"][0])
		self.assertIn("organization", result["records"][0])

	def test_get_data_keeps_the_parts_moved_out(self):
		old = get_data("CRM Deal", "list")

		self.assertEqual(old["fields"], list_fields.get_column_fields("CRM Deal"))
		self.assertEqual(old["views"], get_views("CRM Deal"))
		self.assertEqual(old["form_script"], get_form_script("CRM Deal"))
		self.assertEqual(old["list_script"], get_form_script("CRM Deal", "List"))
		self.assertEqual(set(old), GET_DATA_KEYS)


class TestCardsView(IntegrationTestCase):
	"""A cards view loads the fields its cards name, with the titles of its Link and Dynamic Link values."""

	def setUp(self):
		frappe.set_user("Administrator")
		self.deal = create_test_deal(organization="Cards View Org")
		self.lead = frappe.get_doc(
			{"doctype": "CRM Lead", "first_name": "Cards", "last_name": "Lead"}
		).insert()
		self.notes = {
			reference: frappe.get_doc(
				{
					"doctype": "FCRM Note",
					"title": f"Cards view note {reference}",
					"content": "<p>Body</p>",
					"reference_doctype": doctype,
					"reference_docname": name,
				}
			).insert()
			for reference, doctype, name in (
				("deal", "CRM Deal", self.deal.name),
				("lead", "CRM Lead", self.lead.name),
				("none", None, None),
			)
		}

	def tearDown(self):
		frappe.db.rollback()

	def get_cards(self, **kwargs):
		return list_api.get_list_view(
			"FCRM Note",
			filters={"title": ["like", "Cards view note%"]},
			view_type="cards",
			fields=["title", "reference_doctype", "reference_docname", "owner"],
			**kwargs,
		)

	def test_cards_have_their_fields_and_no_columns(self):
		result = self.get_cards()
		self.assertNotIn("columns", result)
		self.assertEqual(result["view"]["type"], "cards")
		self.assertEqual(result["total"], 3)
		for record in result["records"]:
			self.assertNotIn("content", record)
			self.assertLessEqual({"name", "title", "reference_doctype", "reference_docname"}, set(record))

	def test_dynamic_link_values_get_titles(self):
		titles = self.get_cards()["link_titles"]
		self.assertEqual(titles[f"CRM Deal::{self.deal.name}"], self.deal.organization)
		self.assertEqual(titles[f"CRM Lead::{self.lead.name}"], self.lead.lead_name)
		self.assertEqual(titles["User::Administrator"], "Administrator")

	def test_a_list_dynamic_link_column_loads_its_doctype(self):
		result = list_api.get_list_view(
			"FCRM Note",
			filters={"title": ["like", "Cards view note%"]},
			columns=[{"key": "reference_docname", "label": "Reference", "type": "Dynamic Link"}],
		)
		self.assertIn("reference_doctype", result["records"][0])
		self.assertIn(f"CRM Deal::{self.deal.name}", result["link_titles"])

	def test_note_list_has_default_columns(self):
		result = list_api.get_list_view("FCRM Note", filters={}, view_type="list")
		self.assertEqual(
			[column["key"] for column in result["columns"]],
			["title", "content", "reference_docname", "owner", "modified"],
		)

	def test_a_cards_view_saves(self):
		from crm.fcrm.doctype.crm_view_settings import crm_view_settings

		view = crm_view_settings.create_or_update_standard_view({"doctype": "FCRM Note", "type": "cards"})
		self.assertEqual((view.type, view.label), ("cards", "Cards"))


class TestListViewDefaults(IntegrationTestCase):
	"""A doctype with no list hooks gets its list view from meta."""

	def setUp(self):
		frappe.set_user("Administrator")
		frappe.db.delete("CRM View Settings", {"dt": ("in", ("ToDo", "Note"))})
		frappe.get_doc({"doctype": "ToDo", "description": "List view defaults row"}).insert()

	def test_no_hooks_gets_title_and_in_list_view_columns(self):
		meta = frappe.get_meta("ToDo")
		in_list_view = [
			f.fieldname for f in meta.fields if f.in_list_view and f.fieldname != meta.title_field
		]

		result = list_api.get_list_view("ToDo")

		keys = [c["key"] for c in result["columns"]]
		self.assertEqual(keys, [meta.title_field, *in_list_view, "modified"][:7])
		self.assertEqual(result["view"]["order_by"], f"{meta.sort_field} {meta.sort_order}".lower())
		self.assertTrue(result["records"])

	def test_group_by_defaults_to_the_status_select(self):
		result = list_api.get_list_view("ToDo", view_type="group_by")
		self.assertEqual(result["view"]["group_by_field"], "status")

	def test_kanban_cards_have_a_name(self):
		result = list_api.get_kanban_view("ToDo")
		records = [r for column in result["columns"] for r in column["records"]]

		self.assertTrue(records)
		self.assertTrue(all(r["name"] for r in records))
		self.assertNotIn("", [column["name"] for column in result["columns"]])

	def test_kanban_column_field_must_be_a_select_or_link(self):
		with self.assertRaises(frappe.ValidationError):
			list_api.get_kanban_view("ToDo", column_field="description")
		with self.assertRaises(frappe.ValidationError):
			list_api.get_kanban_view("ToDo", column_field="no_such_field")

	def test_kanban_without_a_select_field_has_no_columns(self):
		result = list_api.get_kanban_view("Note")
		self.assertIsNone(result["view"]["column_field"])
		self.assertEqual(result["columns"], [])
		self.assertEqual(result["view"]["title_field"], "title")

	def test_saved_view_fills_the_arguments_left_out(self):
		view = frappe.get_doc(
			doctype="CRM View Settings",
			label="Open todos",
			dt="ToDo",
			user="Administrator",
			type="list",
			filters='{"status": "Open"}',
			order_by="creation asc",
			columns='[{"key": "status", "label": "Status", "type": "Select", "width": "8rem"}]',
			rows='["name"]',
		).insert()

		result = list_api.get_list_view("ToDo", view_name=view.name)

		self.assertEqual(result["view"]["filters"], {"status": "Open"})
		self.assertEqual(result["view"]["order_by"], "creation asc")
		self.assertEqual([c["key"] for c in result["columns"]], ["status"])
		self.assertTrue(all(r["status"] == "Open" for r in result["records"]))

		frappe.set_user("crm.user1@example.com")
		with self.assertRaises(frappe.PermissionError):
			list_api.get_list_view("ToDo", view_name=view.name)


class TestMetaListDefaults(IntegrationTestCase):
	"""The column and Group by rules, on doctypes built in memory."""

	def test_title_field_then_list_fields_then_modified(self):
		defaults = meta_defaults([field("title"), field("city", in_list_view=1)], title_field="title")
		self.assertEqual(keys(defaults), ["title", "city", "modified"])

	def test_name_first_without_a_title_field(self):
		defaults = meta_defaults([field("city", in_list_view=1)])
		self.assertEqual(keys(defaults), ["name", "city", "modified"])

	def test_name_and_modified_when_meta_gives_nothing(self):
		self.assertEqual(keys(meta_defaults([field("notes", "Small Text")])), ["name", "modified"])

	def test_few_list_fields_are_topped_up_to_four(self):
		fields = [
			field("city", in_list_view=1),
			field("notes", "Small Text", reqd=1),
			field("region", in_standard_filter=1),
			field("owner_email", reqd=1),
			field("zip", in_standard_filter=1),
			field("country", reqd=1),
		]
		self.assertEqual(
			keys(meta_defaults(fields)), ["name", "city", "region", "owner_email", "zip", "modified"]
		)

	def test_at_most_seven_columns(self):
		defaults = meta_defaults([field(f"field_{i}", in_list_view=1) for i in range(10)], is_submittable=1)
		self.assertEqual(len(defaults.columns), 7)
		self.assertEqual(keys(defaults)[-2:], ["docstatus", "modified"])

	def test_submittable_shows_its_own_status_field(self):
		defaults = meta_defaults([field("status", "Select", options="Draft\nPaid")], is_submittable=1)
		self.assertEqual(keys(defaults), ["name", "status", "modified"])

	def test_group_by_field_is_status_else_owner(self):
		# status only when the Group by menu offers it: a Select or Link that shows
		self.assertEqual(meta_defaults([field("status", "Select", options="Open")]).group_by_field, "status")
		self.assertEqual(meta_defaults([field("status", "Link", options="User")]).group_by_field, "status")
		self.assertEqual(meta_defaults([field("status")]).group_by_field, "owner")
		hidden = field("status", "Select", options="Open", hidden=1)
		self.assertEqual(meta_defaults([hidden]).group_by_field, "owner")
		kind = field("kind", "Select", options="A\nB", in_list_view=1)
		self.assertEqual(meta_defaults([kind]).group_by_field, "owner")

	def test_kanban_field_prefers_status_then_list_view_select(self):
		region = field("region", "Select", options="N\nS")
		kind = field("kind", "Select", options="A\nB", in_list_view=1)
		status = field("status", "Select", options="Open\nClosed")
		party = field("party", "Link", options="User", in_list_view=1)

		self.assertEqual(meta_defaults([region, kind, status, party]).select_field, "status")
		self.assertEqual(meta_defaults([region, kind, party]).select_field, "kind")
		self.assertEqual(meta_defaults([region, party]).select_field, "region")
		self.assertIsNone(meta_defaults([party]).select_field)

	def test_naming_series_is_never_a_default(self):
		series = field("naming_series", "Select", options="DEAL-.#####", reqd=1, in_standard_filter=1)
		defaults = meta_defaults([series, field("city", in_list_view=1)])
		self.assertIsNone(defaults.select_field)
		self.assertEqual(keys(defaults), ["name", "city", "modified"])


class TestVirtualFieldsAreNotQueryable(IntegrationTestCase):
	"""Virtual fields have no column, so the query builder refuses to sort, filter or group by them."""

	def setUp(self):
		meta = Meta(
			frappe.get_doc(
				{
					"doctype": "DocType",
					"name": "Virtual Field Test",
					"module": "FCRM",
					"fields": [field("city"), field("message_count", "Int", is_virtual=1)],
				}
			)
		)
		patcher = patch("frappe.get_meta", return_value=meta)
		patcher.start()
		self.addCleanup(patcher.stop)

	def test_sort_fields_skip_virtual_fields(self):
		self.assert_offers_only_city(list_fields.get_sort_fields("ToDo"))

	def test_filter_fields_skip_virtual_fields(self):
		self.assert_offers_only_city(list_fields.get_filter_fields("ToDo"))

	def test_group_by_fields_skip_virtual_fields(self):
		self.assert_offers_only_city(list_fields.get_group_by_fields("ToDo"))

	def assert_offers_only_city(self, fields):
		fieldnames = {f["fieldname"] for f in fields}
		self.assertIn("city", fieldnames)
		self.assertNotIn("message_count", fieldnames)


GET_DATA_KEYS = {
	"data",
	"columns",
	"rows",
	"fields",
	"column_field",
	"title_field",
	"kanban_columns",
	"kanban_fields",
	"group_by_field",
	"page_length",
	"page_length_count",
	"is_default",
	"views",
	"total_count",
	"row_count",
	"form_script",
	"list_script",
	"view_type",
}


def get_data(doctype, view_type, **kwargs):
	view = {
		"view_type": view_type,
		"group_by_field": kwargs.pop("group_by_field", None),
		"custom_view_name": kwargs.pop("custom_view_name", None),
	}
	return doc.get_data(doctype=doctype, filters={}, order_by="modified desc", view=view, **kwargs)


def lean(column):
	return {key: column.get(key) for key in ("key", "label", "type", "width")}


def field(fieldname, fieldtype="Data", **properties):
	return {"fieldname": fieldname, "label": fieldname.title(), "fieldtype": fieldtype, **properties}


def meta_defaults(fields, **properties):
	doctype = frappe.get_doc(
		{"doctype": "DocType", "name": "List Defaults Test", "module": "FCRM", "fields": fields, **properties}
	)
	return MetaListDefaults(Meta(doctype))


def keys(defaults):
	return [column["key"] for column in defaults.columns]


class TestListViewPaging(IntegrationTestCase):
	"""page_length is capped, and start reaches the records past a page."""

	def setUp(self):
		frappe.set_user("Administrator")
		for i in range(3):
			frappe.get_doc(doctype="ToDo", description=f"Count limit test {i}").insert()

	def tearDown(self):
		frappe.db.rollback()

	def get_names(self, **kwargs):
		result = list_api.get_list_view(
			"ToDo", filters=COUNT_LIMIT_FILTERS, order_by="description asc", **kwargs
		)
		return [record["name"] for record in result["records"]]

	def test_page_length_is_bounded(self):
		with patch.object(list_api, "MAX_PAGE_LENGTH", 2):
			self.assertEqual(len(self.get_names(page_length=100_000)), 2)
		self.assertEqual(len(self.get_names(page_length=0)), 1)

	def test_start_skips_records_for_the_next_page(self):
		every = self.get_names(page_length=3)
		self.assertEqual(self.get_names(page_length=2) + self.get_names(page_length=2, start=2), every)
