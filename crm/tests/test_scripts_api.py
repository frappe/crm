import json
from contextlib import contextmanager
from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from crm.api import customize
from crm.api.customize import ui as customize_ui
from crm.page_scripts.names import SiteNames
from crm.page_scripts.test_checker import insert_api_script, require_node
from crm.patches.v1_0 import delete_standard_form_scripts

GOOD = "export default {\n  tabs: { emails: { hidden: (page) => page.doc.status === 'Lost' } },\n}"
WRONG = "export default { tabs: { email: { hidden: true } } }"
CLASS_SCRIPT = "class CRMDeal {\n  onRender() {}\n}"
SETUP_FORM = "function setupForm({ doc }) {\n  return { actions: [] }\n}"
NON_ADMIN = "page-scripts-test-user@example.com"
PAGES = ("CRM Deal", "CRM Lead", "CRM Organization")
JSON_BODY = ("keys", "properties", "handlers", "page")
# measured on the test site: Deal 3,574 (the generic page, with its products table, the tabs its
# record.js adds, the quick actions Lead and Deal add and the labels of the Side Panel sections
# whose names do not say them); Lead and Organization are smaller. The `when` of the side panel
# sections (SLA and the record.js ones) adds 120 on Deal (3,538 to 3,658 on a bench site), 86 on Lead;
# the header actions the record.js adds 43 more on Deal (3,701), 18 on Lead; the people section and
# the sections' sticky add 59 more on Deal (3,822 on a bench site); the installed apps' commands
# (page.<app>.*, at most MAX_COMMANDS) add 111 with CRM and Telephony; an action's form, its hooks
# and what a site sets on CRM's actions add 249 more on Deal; with dialogSize (Deal 4,331, Lead 4,286
# with its Convert form); an action's shortcut adds 22 (Deal 4,353); the find_field quick action
# and its `when` add 42 (Deal 4,441)
JSON_LIMIT = 4500
DEAL_LAYOUTS = {
	"Data Fields": {"closed_date", "organization", "products"},
	"Side Panel": {"organization", "lost_notes"},
	"Quick Entry": set(),
}
# measured on the test site: Deal 1,451, Lead 1,301, Organization 454
DOC_LIMIT = 1600
LIST_SCRIPT = """export default {
  rowActions: { visit: { label: 'Visit', hidden: (page, row) => !row.website, run: (page, row) => page.openUrl(row.website) } },
  fetch: ['website'],
}"""
KANBAN_SCRIPT = "export default { counts: ['notes', 'tasks'], cardActions: ['note'] }"
APP_TABS_SCRIPT = """export default {
  tabs: { whatsapp: { hidden: true }, events: { label: 'Meetings', icon: 'lucide-calendar-days' } },
  order: { tabs: ['events'] },
  onOpen(page) { page.tabs.activate('events') },
}"""
APP_ACTIONS_SCRIPT = """export default {
  header: { convert: { label: 'Make deal' }, enrich: { hidden: true } },
  quickActions: { website: { hidden: true } },
  order: { header: ['convert'], quickActions: ['followUp'] },
}"""
APP_SECTIONS_SCRIPT = """export default {
  panelSections: { next_step: { hidden: true }, sla: { hidden: true } },
  order: { panelSections: ['connections', 'next_step'] },
}"""
# measured on the test site: Deal List 5,132, Lead Kanban 3,287; the API Server Script rule adds 114;
# with CRM's and Telephony's commands and their rule, the action form, its hooks on header and row
# actions, what New does and the browser-only rule; dialogSize and New's form on Deal and Lead
# (Deal List 7,203, Lead List 7,106); an action's shortcut adds 68 (Deal List 7,271 on the CI site,
# 7,236 on a bench site); bulkEdit, import, pageFilterLabel and autoReload add about 395
# (Deal List 7,662 on a bench site)
LIST_LIMIT = 7750


def setUpModule():
	require_node()


def clear_rows(doctype: str = "CRM Deal"):
	frappe.db.delete("CRM Form Script", {"dt": doctype})


def insert_row(name: str, script: str, **values):
	row = {"doctype": "CRM Form Script", "name": name, "dt": "CRM Deal", "view": "Form", "script": script}
	return frappe.get_doc({**row, "enabled": 1, **values}).insert()


def compact_length(value) -> int:
	return len(json.dumps(value, separators=(",", ":")))


class TestScriptReads(IntegrationTestCase):
	def test_reads_do_not_write(self):
		insert_row("Old class for reads", CLASS_SCRIPT)
		writes = frappe.db.transaction_writes
		customize.get_script_context("CRM Deal", "Form")
		customize.get_scripts("CRM Deal", "Form", with_script=True)
		customize.check_script("CRM Deal", "Form", GOOD)
		for view, script in (("List", LIST_SCRIPT), ("Kanban", KANBAN_SCRIPT)):
			customize.get_script_context("CRM Deal", view)
			customize.check_script("CRM Deal", view, script)
		self.assertEqual(frappe.db.transaction_writes, writes)


class TestPermission(IntegrationTestCase):
	def test_only_system_manager(self):
		if not frappe.db.exists("User", NON_ADMIN):
			user = frappe.get_doc({"doctype": "User", "email": NON_ADMIN, "first_name": "Scripts"}).insert()
			user.add_roles("Sales Manager")
		with self.set_user(NON_ADMIN):
			for call in (
				lambda: customize.get_script_context("CRM Deal", "Form"),
				lambda: customize.check_script("CRM Deal", "Form", GOOD),
				lambda: customize.save_script("CRM Deal", "Form", GOOD),
				lambda: customize.get_scripts("CRM Deal", "Form"),
				lambda: customize_ui.reorder_scripts("CRM Deal", "Form", []),
				lambda: customize.delete_script("Any script"),
			):
				self.assertRaises(frappe.PermissionError, call)


class TestGetScriptContext(IntegrationTestCase):
	def test_contract(self):
		clear_rows()
		insert_row("Site page script", GOOD)
		insert_row("Old class", CLASS_SCRIPT)
		context = customize.get_script_context("CRM Deal", "Form")
		self.assertEqual(
			set(context),
			{
				"rules",
				"views",
				"keys",
				"properties",
				"handlers",
				"page",
				"doc",
				"apiServerScripts",
				"script",
				"other_scripts",
			},
		)
		self.assertEqual(context["script"], {"name": "Site page script", "script": GOOD})
		[other] = context["other_scripts"]
		self.assertEqual(set(other), {"name", "format", "is_standard", "enabled", "priority", "summary"})
		self.assertEqual(
			(other["format"], other["summary"]), ("old", "Old-format script: Class CRMDeal (onRender).")
		)

	def test_the_deal_has_the_generic_page(self):
		deal = customize.get_script_context("CRM Deal", "Form")
		# the page has no header action of its own: these are the Deal's record.js
		self.assertEqual(deal["keys"]["header"]["builtin"], ["enrich", "create_quotation", "view_customer"])
		self.assertEqual(deal["keys"]["tabs"]["builtinTakes"], ["hidden", "label", "icon"])
		self.assertIn("details", deal["keys"]["tabs"]["builtin"])
		self.assertIn("connections", deal["keys"]["panelSections"]["builtin"])
		self.assertIn("products", deal["keys"]["fields"]["tables"])

	def test_every_tab_action_and_section_is_named_with_the_app_s_own(self):
		keys = customize.get_script_context("CRM Deal", "Form")["keys"]
		# CRM's record.js adds these: a site script may hide or order them
		for tab in ("events", "whatsapp", "quotations"):
			self.assertIn(tab, keys["tabs"]["builtin"])
		for action in ("call", "followUp", "scheduleEvent"):
			self.assertIn(action, keys["quickActions"]["builtin"])
		for section in ("sla", "next_step", "contacts_section"):
			self.assertIn(section, keys["panelSections"]["builtin"])

	def test_a_side_panel_section_whose_name_does_not_say_it_gets_its_label(self):
		labels = {"section_jHhQ": "Budget", "next_step": "Next step", "organization_section": "Organization"}
		with patch.object(SiteNames, "panel_section_labels", labels):
			sections = customize.get_script_context("CRM Deal", "Form")["keys"]["panelSections"]
		self.assertIn("section_jHhQ", sections["builtin"])
		self.assertEqual(
			sections["labels"], {"section_jHhQ": "Budget", "organization_section": "Organization"}
		)

	def test_lists_the_tabs_crm_files_add_with_when_they_show(self):
		lead = customize.get_script_context("CRM Lead", "Form")["keys"]["tabs"]
		self.assertEqual(lead["builtin"][-2:], ["events", "whatsapp"])
		self.assertEqual(lead["when"]["events"], "saved record")
		self.assertIn("WhatsApp enabled", lead["when"]["whatsapp"])
		self.assertEqual(lead["when"]["emails"], "has email field")
		deal = customize.get_script_context("CRM Deal", "Form")["keys"]["tabs"]
		self.assertEqual(deal["builtin"][-3:], ["events", "whatsapp", "quotations"])
		organization = customize.get_script_context("CRM Organization", "Form")["keys"]["tabs"]
		self.assertEqual(organization["builtin"][-1], "deals")
		self.assertNotIn("deals", organization["when"])
		self.assertNotIn("whatsapp", organization["builtin"])

	def test_lists_the_panel_sections_crm_files_add_with_when_they_show(self):
		lead = customize.get_script_context("CRM Lead", "Form")["keys"]["panelSections"]
		self.assertEqual(lead["builtin"][:3], ["people", "sla", "connections"])
		self.assertIn("sticky", lead["builtinTakes"])
		self.assertEqual(lead["builtin"][-1], "next_step")
		self.assertEqual(lead["when"]["sla"], "has an SLA")
		self.assertIn("next step", lead["when"]["next_step"])
		deal = customize.get_script_context("CRM Deal", "Form")["keys"]["panelSections"]
		# the record.js section takes the place of the layout's, so it is listed once
		self.assertEqual(deal["builtin"].count("contacts_section"), 1)
		self.assertEqual(deal["when"]["contacts_section"], "saved record")
		organization = customize.get_script_context("CRM Organization", "Form")["keys"]["panelSections"]
		self.assertEqual(organization["builtin"][-1], "contacts")
		self.assertNotIn("next_step", organization["builtin"])

	def test_lists_the_header_actions_crm_files_add(self):
		header = lambda doctype: customize.get_script_context(doctype, "Form")["keys"]["header"]["builtin"]  # noqa: E731
		self.assertEqual(header("CRM Lead"), ["enrich", "convert", "view_deal"])
		self.assertEqual(header("CRM Deal"), ["enrich", "create_quotation", "view_customer"])
		self.assertEqual(header("CRM Organization"), ["enrich"])
		self.assertEqual(header("Contact"), [])

	def test_lists_the_installed_apps_commands_with_their_rules(self):
		context = customize.get_script_context("CRM Lead", "Form")
		self.assertEqual(context["page"]["crm.openSettings"], "({page?}) Open CRM settings, at a page.")
		installed = frappe.get_installed_apps()
		groups = {name.split(".")[0] for name in context["page"] if "." in name}
		apps = groups - {"toast", "dialog", "tabs", "fields"}
		self.assertTrue(apps <= set(installed), apps)
		self.assertTrue(any(rule.startswith("page.<app>.<name>") for rule in context["rules"]))
		self.assertNotIn("commandsTotal", context)
		list_page = customize.get_script_context("CRM Lead", "List")["page"]
		self.assertIn("crm.openSettings", list_page)

	def test_describes_the_header_actions_crm_files_add_and_what_a_site_sets(self):
		header = customize.get_script_context("CRM Deal", "Form")["keys"]["header"]
		self.assertEqual(
			header["builtinTakes"],
			["hidden", "label", "icon", "dialogSize", "defaults", "beforeRun", "afterRun"],
		)
		# its actions run functions: nothing more to say than their names
		self.assertNotIn("actions", header)

	def test_describes_the_call_log_actions(self):
		context = customize.get_script_context("CRM Call Log", "Form")
		header = context["keys"]["header"]
		self.assertEqual(
			header["builtin"],
			[
				"call_back",
				"call_again",
				"create_lead",
				"add_note",
				"add_task",
				"add_follow_up",
				"download_recording",
			],
		)
		# only Create Lead has a form and a method; the others run functions
		self.assertEqual(
			header["actions"],
			{
				"create_lead": {
					"form": "CRM Lead · Quick Entry",
					"calls": "crm.api.lead.create_lead_from_call_log",
					"dialogSize": "3xl",
				}
			},
		)
		self.assertLessEqual(len(json.dumps({key: context[key] for key in JSON_BODY})), JSON_LIMIT)

	def test_describes_the_call_log_row_actions(self):
		context = customize.get_script_context("CRM Call Log", "List")
		row_actions = context["keys"]["rowActions"]
		self.assertEqual(row_actions["builtin"], ["call_back", "call_again", "create_lead"])
		self.assertEqual(
			row_actions["builtinTakes"],
			["hidden", "label", "icon", "dialogSize", "defaults", "beforeRun", "afterRun"],
		)
		body = {key: context.get(key) for key in ("rules", *JSON_BODY, "row")}
		self.assertLessEqual(compact_length(body), LIST_LIMIT)

	def test_describes_crm_lead_s_convert(self):
		header = customize.get_script_context("CRM Lead", "Form")["keys"]["header"]
		self.assertIn("dialogSize", header["builtinTakes"])
		self.assertEqual(
			header["actions"]["convert"],
			{
				"form": "CRM Deal · Required Fields · existing: organization, contact",
				"calls": "crm.api.lead.convert_to_deal",
				"dialogSize": "xl",
			},
		)

	def test_describes_what_new_does_on_a_list(self):
		create = customize.get_script_context("CRM Organization", "List")["keys"]["create"]
		self.assertEqual(create["takes"], ["dialogSize", "defaults", "beforeRun", "afterRun"])
		self.assertEqual(
			create["action"], {"form": "CRM Organization · Quick Entry", "calls": "frappe.client.insert(doc)"}
		)
		deal = customize.get_script_context("CRM Deal", "List")["keys"]["create"]
		self.assertEqual(
			deal["action"],
			{
				"form": "CRM Deal · Quick Entry · existing: organization, contact",
				"calls": "crm.api.deal.create_deal",
				"dialogSize": "3xl",
			},
		)

	def test_rules_say_action_hooks_run_only_in_the_browser(self):
		for view in ("Form", "List"):
			rules = " ".join(customize.get_script_context("CRM Deal", view)["rules"])
			self.assertIn("run in the browser only", rules)

	def test_only_tables_the_page_draws(self):
		tables = customize.get_script_context("CRM Deal", "Form")["keys"]["fields"]["tables"]
		self.assertIn("products", tables)
		self.assertNotIn("rolling_responses", tables)
		self.assertNotIn("status_change_log", tables)
		script = (
			"export default { fields: { 'status_change_log.log_owner': { hidden: (page) => !page.isNew } } }"
		)
		self.assertEqual(customize.check_script("CRM Deal", "Form", script)["problems"], [])

	def test_add_with_says_how_to_add_an_item(self):
		keys = customize.get_script_context("CRM Deal", "Form")["keys"]
		self.assertNotIn("notHere", keys["quickActions"])
		self.assertEqual(keys["quickActions"]["addWith"], "label+run or label+items")
		self.assertEqual(keys["tabs"]["addWith"], "label+linkedList or label+render")

	def test_leaves_out_what_only_crm_files_set(self):
		context = customize.get_script_context("CRM Deal", "Form")
		self.assertNotIn("timelineRows", context["keys"])
		self.assertNotIn("body", context["keys"])
		self.assertEqual(context["keys"]["activityTabs"]["names"], ["calls", "tasks", "notes"])
		listed = {name for names in context["properties"]["tab"] for name in names.split(",")}
		self.assertNotIn("component", listed)
		self.assertEqual(context["properties"]["tab"]["label,icon"], "string")
		self.assertEqual(context["handlers"]["afterSave"], "(page, changed)")

	def test_a_dialog_record_says_so(self):
		task = customize.get_script_context("CRM Task", "Form")
		self.assertIn("opens in a dialog", task["opensIn"])
		self.assertIn("full page (<record address>/page) draws tabs and panelSections", task["opensIn"])
		self.assertNotIn("body", task["keys"])
		self.assertNotIn("opensIn", customize.get_script_context("CRM Deal", "Form"))
		self.assertNotIn("opensIn", customize.get_script_context("CRM Task", "List"))

	def test_list_view_has_its_own_keys_and_page(self):
		context = customize.get_script_context("CRM Deal", "List")
		self.assertEqual(
			list(context["keys"]),
			[
				"header",
				"rowActions",
				"bulkActions",
				"columns",
				"switches",
				"emptyState",
				"create",
				"fetch",
				"rowTitle",
				"bulkEdit",
				"import",
				"pageFilterLabel",
				"autoReload",
			],
		)
		self.assertIn("selection", context["page"])
		self.assertNotIn("doc", context)
		self.assertFalse(any("save" in names.split(",") for names in context["page"]))
		self.assertEqual(context["properties"]["rowAction"]["hidden"], "boolean|fn(page, row)")

	def test_list_context_lists_the_row_fields(self):
		context = customize.get_script_context("CRM Deal", "List")
		self.assertEqual(
			set(context),
			{
				"rules",
				"views",
				"keys",
				"properties",
				"handlers",
				"page",
				"row",
				"apiServerScripts",
				"script",
				"other_scripts",
			},
		)
		row = context["row"]
		self.assertEqual(list(row)[:3], ["note", "loaded", "fetch"])
		loaded, fetch = row["loaded"].split(","), row["fetch"].split(",")
		self.assertIn("name", loaded)
		# the site-default columns can change, so a script fetches them
		self.assertNotIn("status:Link CRM Deal Status", loaded)
		self.assertIn("status:Link CRM Deal Status", fetch)
		self.assertIn("website:Data", fetch)
		self.assertNotIn("products:Table CRM Products", fetch)
		self.assertTrue(any("fetch" in rule for rule in context["rules"]))
		self.assertFalse(any("table rows" in rule for rule in context["rules"]))

	def test_row_context_lists_each_select_fields_options(self):
		for view in ("List", "Kanban"):
			row = customize.get_script_context("CRM Task", view)["row"]
			self.assertEqual(row["options"]["priority"], ["Low", "Medium", "High"], view)
			self.assertIn("Backlog", row["options"]["status"], view)
			self.assertIn("icon or tooltip map", row["note"], view)

	def test_a_long_option_list_is_cut_with_a_marker(self):
		with patch("crm.page_scripts.fields.LISTED_OPTIONS", 2):
			options = customize.get_script_context("CRM Task", "List")["row"]["options"]
		self.assertEqual(options["priority"], ["Low", "Medium", "+1 more"])

	def test_kanban_context_names_counts_and_card_actions(self):
		context = customize.get_script_context("CRM Lead", "Kanban")
		keys = context["keys"]
		self.assertEqual(list(keys), ["columns", "counts", "cardActions"])
		self.assertEqual(keys["counts"]["names"], ["emails", "comments", "notes", "tasks"])
		self.assertEqual(keys["cardActions"]["names"], ["note", "task", "call"])
		self.assertEqual(context["handlers"], {})
		self.assertNotIn("page", context)
		self.assertIn("_note_count", context["row"]["loaded"].split(","))
		self.assertIn("List page script", context["row"]["note"])

	def test_a_context_says_how_the_doctypes_pages_show(self):
		note = customize.get_script_context("FCRM Note", "List")["views"]
		self.assertEqual(note, {"record": "dialog", "views": ["list", "cards"], "default_view": "cards"})
		deal = customize.get_script_context("CRM Deal", "Form")["views"]
		self.assertEqual(deal, {"views": ["list", "group_by", "kanban"], "default_view": "list"})

	def test_cards_context_names_the_card_keys(self):
		context = customize.get_script_context("FCRM Note", "Cards")
		keys = context["keys"]
		self.assertEqual(list(keys), ["title", "subtitle", "body", "bodyLines", "footer", "columns"])
		self.assertEqual(keys["bodyLines"]["type"], "number only")
		self.assertIn("Text Editor", keys["body"]["note"])
		self.assertNotIn("page", context)
		self.assertIsNone(context["script"])
		self.assertIn("cards.js", context["row"]["note"])
		self.assertTrue(any("save_script does not take it" in rule for rule in context["rules"]))
		self.assertNotIn("content", context["row"]["loaded"].split(","))

	def test_a_cards_script_is_checked_not_saved(self):
		result = customize.check_script("FCRM Note", "Cards", "export default { bodyLines: 9 }")
		self.assertEqual([p["code"] for p in result["problems"]], ["wrong_type"])
		with self.assertRaises(frappe.FrappeTypeError):
			frappe.call(customize.save_script, doctype="FCRM Note", view="Cards", script="export default {}")

	def test_list_and_kanban_contexts_are_within_budget(self):
		for doctype, view in (
			("CRM Deal", "List"),
			("CRM Lead", "List"),
			("CRM Deal", "Kanban"),
			("CRM Lead", "Kanban"),
		):
			context = customize.get_script_context(doctype, view)
			body = {key: context.get(key) for key in ("rules", *JSON_BODY, "row")}
			self.assertLessEqual(compact_length(body), LIST_LIMIT, (doctype, view))


class TestContextServerScripts(IntegrationTestCase):
	def setUp(self):
		self.enterContext(self.enable_safe_exec())
		self.addCleanup(frappe.client_cache.delete_value, "server_script_map")

	def test_lists_the_enabled_api_server_scripts(self):
		insert_api_script("zz_page_score")
		insert_api_script("aa_page_score")
		insert_api_script("mm_page_old", disabled=1)
		for view in ("Form", "List"):
			names = customize.get_script_context("CRM Deal", view)["apiServerScripts"]["names"]
			self.assertEqual([n for n in names if "_page_" in n], ["aa_page_score", "zz_page_score"], view)
		self.assertNotIn("apiServerScripts", customize.get_script_context("CRM Deal", "Kanban"))
		rules = customize.get_script_context("CRM Deal", "Form")["rules"]
		self.assertTrue(any("API Server Script" in rule for rule in rules))

	def test_a_scheduler_event_script_is_not_listed(self):
		insert_api_script("page_score")
		frappe.get_doc(
			doctype="Server Script",
			name="Page script test scheduler",
			script_type="Scheduler Event",
			event_frequency="Daily",
			script="pass",
		).insert()
		names = customize.get_script_context("CRM Deal", "Form")["apiServerScripts"]["names"]
		self.assertIn("page_score", names)
		self.assertNotIn(None, names)

	def test_a_long_list_is_cut_with_the_total(self):
		frappe.db.set_value("Server Script", {"script_type": "API"}, "disabled", 1)
		for name in ("page_a", "page_b", "page_c"):
			insert_api_script(name)
		with patch("crm.page_scripts.context.MAX_SERVER_SCRIPTS", 2):
			listed = customize.get_script_context("CRM Deal", "Form")["apiServerScripts"]
		self.assertEqual(listed, {"names": ["page_a", "page_b"], "total": 3})
		with patch("crm.page_scripts.context.MAX_SERVER_SCRIPTS", 3):
			listed = customize.get_script_context("CRM Deal", "Form")["apiServerScripts"]
		self.assertEqual(listed, {"names": ["page_a", "page_b", "page_c"]})


class TestContextForms(IntegrationTestCase):
	def test_rules_come_first_and_are_short(self):
		context = customize.get_script_context("CRM Deal", "Form")
		self.assertEqual(next(iter(context)), "rules")
		self.assertTrue(all(isinstance(rule, str) for rule in context["rules"]))
		# 999 before the API Server Script rule (114), the app commands rule (90), the browser-only
		# rule and run's args (156)
		self.assertLessEqual(len(json.dumps(context["rules"])), 1400)
		self.assertTrue(any("save_script" in rule for rule in context["rules"]))

	def test_a_rule_keeps_values_from_table_rows_on_row_add_and_remove(self):
		rules = customize.get_script_context("CRM Deal", "Form")["rules"]
		[rule] = [rule for rule in rules if "table rows" in rule]
		for name in ("onRowAdd", "onRowRemove", "onChange"):
			self.assertIn(name, rule)

	def test_json_form_is_within_budget(self):
		for doctype in PAGES:
			context = customize.get_script_context(doctype, "Form")
			body = {key: context[key] for key in JSON_BODY}
			self.assertLessEqual(len(json.dumps(body, separators=(",", ":"))), JSON_LIMIT, doctype)

	def test_doc_fields_are_within_their_own_budget(self):
		for doctype in PAGES:
			doc = customize.get_script_context(doctype, "Form")["doc"]
			self.assertLessEqual(len(json.dumps(doc, separators=(",", ":"))), DOC_LIMIT, doctype)


class TestDocFields(IntegrationTestCase):
	def get_doc(self, doctype: str = "CRM Deal") -> dict:
		with patch.object(SiteNames, "layouts", DEAL_LAYOUTS):
			return customize.get_script_context(doctype, "Form")["doc"]

	def test_fields_are_grouped_by_the_tab_or_panel_that_shows_them(self):
		doc = self.get_doc()
		self.assertEqual(
			list(doc), ["note", "tab details + side panel", "tab details", "side panel", "no tab or panel"]
		)
		self.assertEqual(doc["tab details + side panel"], "organization:Link CRM Organization")
		self.assertEqual(doc["tab details"], "closed_date:Date,products:Table CRM Products")
		self.assertEqual(doc["side panel"], "lost_notes:Text")
		self.assertIn("lost_reason:Link CRM Lost Reason", doc["no tab or panel"].split(","))

	def test_layout_breaks_and_tables_the_page_does_not_draw_are_left_out(self):
		text = ",".join(self.get_doc().values())
		breaks = [
			df.fieldname for df in frappe.get_meta("CRM Deal").fields if df.fieldtype == "Section Break"
		]
		self.assertTrue(breaks)
		for name in (*breaks, "status_change_log", "rolling_responses"):
			self.assertNotRegex(text, rf"\b{name}:", name)

	def test_details_is_a_tab_on_every_width(self):
		for doc in (self.get_doc(), customize.get_script_context("CRM Organization", "Form")["doc"]):
			self.assertNotIn("phone", doc["note"])
			self.assertTrue(any(place.startswith("tab details") for place in doc))


class TestDoctypeWithoutPage(IntegrationTestCase):
	def test_an_unknown_doctype_names_the_close_ones_and_the_record_pages(self):
		for call in (
			lambda: customize.get_script_context("Organization", "Form"),
			lambda: customize.check_script("Organization", "Form", GOOD),
			lambda: customize.save_script("Organization", "Form", GOOD),
		):
			with self.assertRaises(frappe.DoesNotExistError) as raised:
				call()
			message = str(raised.exception)
			self.assertIn("'Organization' has no record page in CRM. Did you mean CRM Organization", message)
			self.assertIn("Record pages: CRM Organization, Contact, CRM Lead, CRM Deal,", message)

	def test_a_name_crm_also_has_points_to_crm_page(self):
		note = customize.get_script_context("Dashboard", "Form")["doctypeNote"]
		self.assertIn("CRM's Dashboard page is CRM Dashboard", note)
		self.assertNotIn("doctypeNote", customize.get_script_context("CRM Lead", "Form"))
		self.assertNotIn("doctypeNote", customize.get_script_context("Contact", "Form"))

	def test_the_doctype_is_escaped_in_the_message(self):
		with self.assertRaises(frappe.DoesNotExistError) as raised:
			customize.check_script("<img src=x onerror=alert(1)>", "Form", GOOD)
		self.assertIn("'&lt;img src=x onerror=alert(1)&gt;' has no record page", str(raised.exception))

	def test_a_child_table_has_no_page(self):
		self.assertRaises(frappe.DoesNotExistError, customize.save_script, "CRM Products", "Form", GOOD)
		self.assertFalse(frappe.db.exists("CRM Form Script", {"dt": "CRM Products"}))
		self.assertIn("rules", customize.get_script_context("Contact", "Form"))


class TestCheckAndSave(IntegrationTestCase):
	def test_check_contract(self):
		result = customize.check_script("CRM Deal", "Form", WRONG)
		self.assertEqual(set(result), {"problems", "summary"})
		[problem] = result["problems"]
		self.assertLessEqual({"level", "path", "code", "message", "known"}, set(problem))
		self.assertIsInstance(result["summary"], str)

	def test_a_script_patches_and_orders_the_tabs_crm_files_add(self):
		for doctype in ("CRM Lead", "CRM Deal"):
			result = customize.check_script(doctype, "Form", APP_TABS_SCRIPT)
			self.assertEqual(result["problems"], [], doctype)
			self.assertEqual(
				result["summary"],
				"Hides tab 'whatsapp'. Changes tab 'events'. Moves tabs 'events' first. Runs on open.",
			)
		# the patch merges over the record.js tab, so any property takes effect
		render = "export default { tabs: { whatsapp: { render: () => null } } }"
		self.assertEqual(customize.check_script("CRM Deal", "Form", render)["problems"], [])

	def test_another_doctype_has_no_such_tabs(self):
		problems = customize.check_script("CRM Organization", "Form", APP_TABS_SCRIPT)["problems"]
		self.assertEqual(
			[(p["code"], p["path"]) for p in problems],
			[("unknown_item", "tabs.whatsapp"), ("unknown_item", "tabs.events")],
		)
		self.assertIn("deals", problems[0]["known"])

	def test_a_script_hides_and_orders_the_panel_sections_crm_files_add(self):
		for doctype in ("CRM Lead", "CRM Deal"):
			result = customize.check_script(doctype, "Form", APP_SECTIONS_SCRIPT)
			self.assertEqual(result["problems"], [], doctype)
			self.assertEqual(
				result["summary"],
				"Hides side panel sections 'next_step', 'sla'. Moves panelSections 'connections', 'next_step' first.",
			)
		# the patch merges over the record.js section, so any property takes effect
		opened = "export default { panelSections: { contacts_section: { opened: false, label: 'People' } } }"
		self.assertEqual(customize.check_script("CRM Deal", "Form", opened)["problems"], [])
		# a layout section on a page whose record.js does not replace it takes hidden only
		problems = customize.check_script("CRM Lead", "Form", opened.replace("contacts", "person"))[
			"problems"
		]
		self.assertEqual([p["code"] for p in problems], ["not_patchable", "not_patchable"])

	def test_a_script_patches_and_orders_the_header_actions_crm_files_add(self):
		result = customize.check_script("CRM Lead", "Form", APP_ACTIONS_SCRIPT)
		self.assertEqual(result["problems"], [])
		self.assertEqual(
			result["summary"],
			"Hides header action 'enrich'. Changes header action 'convert'. Hides quick action 'website'. "
			"Moves header 'convert' first. Moves quickActions 'followUp' first.",
		)
		deal = "export default { header: { create_quotation: { hidden: true }, view_customer: { label: 'Customer' } } }"
		self.assertEqual(customize.check_script("CRM Deal", "Form", deal)["problems"], [])
		task = "export default { header: { 'Redirect Action': { hidden: true } } }"
		self.assertEqual(customize.check_script("CRM Task", "Form", task)["problems"], [])

	def test_another_doctype_has_no_such_header_actions(self):
		problems = customize.check_script("CRM Organization", "Form", APP_ACTIONS_SCRIPT)["problems"]
		self.assertEqual(
			[(p["code"], p["path"]) for p in problems],
			[("unknown_item", "header.convert"), ("unknown_item", "quickActions.website")],
		)

	def test_another_doctype_has_no_such_panel_sections(self):
		problems = customize.check_script("CRM Organization", "Form", APP_SECTIONS_SCRIPT)["problems"]
		self.assertEqual(
			[(p["code"], p["path"]) for p in problems], [("unknown_item", "panelSections.next_step")]
		)

	def test_save_refuses_errors(self):
		clear_rows()
		result = customize.save_script("CRM Deal", "Form", WRONG)
		self.assertEqual((result["saved"], result["name"]), (False, None))
		self.assertFalse(frappe.db.exists("CRM Form Script", {"dt": "CRM Deal"}))

	def test_save_refuses_arguments_the_method_does_not_match(self):
		clear_rows()
		call = "export default {{ async onOpen(page) {{ await page.call('crm.api.customize.check_script', {0}) }} }}"
		result = customize.save_script("CRM Deal", "Form", call.format("{ deal: page.doc.name }"))
		self.assertEqual((result["saved"], result["name"]), (False, None))
		[problem] = result["problems"]
		self.assertEqual((problem["code"], problem["level"]), ("method_arguments", "error"))
		self.assertEqual(problem["known"], ["doctype", "view", "script", "name", "new_name"])
		self.assertIn("'crm.api.customize.check_script' takes (doctype: str, view: ", problem["message"])
		self.assertIn("Missing: doctype, view, script. Not taken: deal.", problem["message"])
		self.assertFalse(frappe.db.exists("CRM Form Script", {"dt": "CRM Deal"}))
		fixed = "{ doctype: page.doctype, view: 'Form', script: '' }"
		self.assertTrue(customize.save_script("CRM Deal", "Form", call.format(fixed))["saved"])

	def test_save_creates_then_updates_the_site_script(self):
		clear_rows()
		standard = insert_row("Standard old", CLASS_SCRIPT, is_standard=1)
		old = insert_row("Custom old", SETUP_FORM)
		first = customize.save_script("CRM Deal", "Form", GOOD)
		self.assertEqual(set(first), {"saved", "name", "summary", "problems"})
		self.assertTrue(first["saved"])
		second = customize.save_script("CRM Deal", "Form", GOOD.replace("Lost", "Won"))
		self.assertEqual(first["name"], second["name"])
		row = frappe.get_doc("CRM Form Script", first["name"])
		self.assertEqual((row.enabled, row.summary), (1, "Hides tab 'emails' by condition."))
		self.assertIn("Won", row.script)
		for unchanged in (standard, old):
			self.assertEqual(
				str(frappe.db.get_value("CRM Form Script", unchanged.name, "modified")),
				str(unchanged.modified),
			)

	def test_several_custom_rows_pick_the_row_that_wins_on_the_page(self):
		clear_rows()
		insert_row("A disabled", GOOD, enabled=0, priority=9)
		insert_row("B enabled", GOOD)
		insert_row("C enabled", GOOD)
		context = customize.get_script_context("CRM Deal", "Form")
		self.assertEqual(context["script"]["name"], "C enabled")
		self.assertEqual({o["name"] for o in context["other_scripts"]}, {"A disabled", "B enabled"})
		self.assertEqual(customize.save_script("CRM Deal", "Form", GOOD)["name"], "C enabled")

	def test_a_higher_priority_beats_a_newer_row(self):
		clear_rows()
		insert_row("A high", GOOD, priority=1)
		insert_row("B newer", GOOD)
		self.assertEqual(customize.get_script_context("CRM Deal", "Form")["script"]["name"], "A high")


class TestScriptsDialog(IntegrationTestCase):
	"""get_scripts, reorder_scripts, delete_script and save_script by name: the record page's Page scripts dialog."""

	def setUp(self):
		clear_rows()

	def get_names(self) -> list[str]:
		return [row["name"] for row in customize.get_scripts("CRM Deal", "Form")]

	def test_check_script_checks_the_name_a_draft_saves_under(self):
		insert_row("Taken", GOOD)
		codes = lambda **names: [  # noqa: E731
			p["code"] for p in customize.check_script("CRM Deal", "Form", GOOD, **names)["problems"]
		]
		self.assertEqual(codes(), [])
		self.assertEqual(codes(new_name="Fresh name"), [])
		self.assertEqual(codes(new_name="Taken"), ["name_taken"])
		# its own name is not taken from itself
		self.assertEqual(codes(name="Taken", new_name="Taken"), [])
		self.assertEqual(codes(new_name="  "), ["name_missing"])

	def test_get_scripts_contract_and_winning_order(self):
		insert_row("Low", GOOD, priority=10)
		insert_row("Old", CLASS_SCRIPT, priority=20, enabled=0)
		insert_row("High", GOOD, priority=30)
		insert_row("Newer low", GOOD, priority=10)
		rows = customize.get_scripts("CRM Deal", "Form")
		self.assertEqual([row["name"] for row in rows], ["High", "Old", "Newer low", "Low"])
		keys = {"name", "enabled", "priority", "format", "is_standard", "summary"}
		self.assertEqual({frozenset(row) for row in rows}, {frozenset(keys)})
		old = rows[1]
		self.assertEqual((old["format"], old["enabled"], old["priority"]), ("old", False, 20))
		self.assertTrue(old["summary"].startswith("Old-format script"))
		self.assertEqual(rows[0]["summary"], "Hides tab 'emails' by condition.")
		with_script = customize.get_scripts("CRM Deal", "Form", with_script=True)
		self.assertEqual(with_script[1]["script"], CLASS_SCRIPT)

	def test_reorder_sets_priorities_in_steps_of_ten(self):
		for name in ("A", "B", "C"):
			insert_row(name, GOOD)
		insert_row("Standard", CLASS_SCRIPT, is_standard=1)
		rows = customize_ui.reorder_scripts("CRM Deal", "Form", ["B", "Standard", "C", "A"])
		self.assertEqual(
			[(row["name"], row["priority"]) for row in rows],
			[("B", 40), ("Standard", 30), ("C", 20), ("A", 10)],
		)
		self.assertEqual(self.get_names(), ["B", "Standard", "C", "A"])

	def test_reorder_needs_every_script_once(self):
		insert_row("A", GOOD)
		insert_row("B", GOOD)
		for names in (["A"], ["A", "B", "B"], ["A", "B", "Unknown"]):
			self.assertRaises(frappe.ValidationError, customize_ui.reorder_scripts, "CRM Deal", "Form", names)

	def test_save_by_name_changes_that_row_only(self):
		insert_row("Site", GOOD)
		insert_row("Other", GOOD, enabled=0)
		result = customize.save_script("CRM Deal", "Form", GOOD.replace("Lost", "Won"), name="Other")
		self.assertEqual((result["saved"], result["name"]), (True, "Other"))
		self.assertEqual(frappe.db.get_value("CRM Form Script", "Other", "enabled"), 0)
		self.assertIn("Won", frappe.db.get_value("CRM Form Script", "Other", "script"))
		self.assertNotIn("Won", frappe.db.get_value("CRM Form Script", "Site", "script"))

	def test_save_switches_a_row_without_its_script(self):
		insert_row("Site", GOOD)
		result = customize.save_script("CRM Deal", "Form", name="Site", enabled=False)
		self.assertEqual((result["saved"], result["summary"]), (True, "Hides tab 'emails' by condition."))
		self.assertEqual(frappe.db.get_value("CRM Form Script", "Site", ["enabled", "script"]), (0, GOOD))

	def test_new_name_creates_a_row_and_refuses_a_taken_name(self):
		insert_row("Site", GOOD)
		result = customize.save_script("CRM Deal", "Form", GOOD, new_name="Second", enabled=False)
		self.assertEqual(result["name"], "Second")
		self.assertEqual(
			frappe.db.get_value("CRM Form Script", "Second", ["dt", "view", "enabled"]),
			("CRM Deal", "Form", 0),
		)
		self.assertRaises(
			frappe.DuplicateEntryError, customize.save_script, "CRM Deal", "Form", GOOD, new_name="Site"
		)
		self.assertRaises(frappe.ValidationError, customize.save_script, "CRM Deal", "Form", new_name="Third")

	def test_a_new_row_goes_on_top(self):
		insert_row("A", GOOD)
		insert_row("B", GOOD)
		customize_ui.reorder_scripts("CRM Deal", "Form", ["A", "B"])
		customize.save_script("CRM Deal", "Form", GOOD, new_name="New")
		self.assertEqual(self.get_names(), ["New", "A", "B"])
		self.assertEqual(frappe.db.get_value("CRM Form Script", "New", "priority"), 30)

	def test_new_name_renames_a_named_row(self):
		insert_row("Site", GOOD)
		result = customize.save_script("CRM Deal", "Form", GOOD, name="Site", new_name="Renamed")
		self.assertEqual(result["name"], "Renamed")
		self.assertEqual(self.get_names(), ["Renamed"])

	def test_a_named_row_of_another_page_is_not_found(self):
		insert_row("Site", GOOD)
		self.assertRaises(
			frappe.DoesNotExistError, customize.save_script, "CRM Lead", "Form", GOOD, name="Site"
		)

	def test_errors_save_nothing(self):
		insert_row("Site", GOOD)
		result = customize.save_script("CRM Deal", "Form", WRONG, name="Site")
		self.assertEqual((result["saved"], result["name"]), (False, None))
		self.assertEqual(frappe.db.get_value("CRM Form Script", "Site", "script"), GOOD)

	def test_an_old_format_row_saves_unchecked(self):
		insert_row("Old", CLASS_SCRIPT)
		changed = CLASS_SCRIPT.replace("onRender() {}", "onLoad() {}")
		with patch("crm.page_scripts.save.ScriptCheck", side_effect=AssertionError("checked")):
			result = customize.save_script("CRM Deal", "Form", changed, name="Old")
		self.assertEqual((result["saved"], result["problems"]), (True, []))
		self.assertEqual(result["summary"], "Old-format script: Class CRMDeal (onLoad).")
		self.assertEqual(frappe.db.get_value("CRM Form Script", "Old", "script"), changed)

	def test_a_standard_row_takes_enabled_and_order_only(self):
		insert_row("Standard", CLASS_SCRIPT, is_standard=1)
		customize.save_script("CRM Deal", "Form", name="Standard", enabled=False)
		self.assertEqual(frappe.db.get_value("CRM Form Script", "Standard", "enabled"), 0)
		changed = CLASS_SCRIPT.replace("onRender", "onLoad")
		self.assertRaises(
			frappe.ValidationError, customize.save_script, "CRM Deal", "Form", changed, name="Standard"
		)
		self.assertRaises(frappe.ValidationError, customize.delete_script, "Standard")

	def test_delete(self):
		insert_row("Site", GOOD)
		self.assertEqual(customize.delete_script("Site"), {"name": "Site", "deleted": True})
		self.assertEqual(self.get_names(), [])
		self.assertRaises(frappe.DoesNotExistError, customize.delete_script, "Site")


class TestListAndKanban(IntegrationTestCase):
	def setUp(self):
		clear_rows()

	def test_check_refuses_another_views_keys_and_page(self):
		[problem] = customize.check_script("CRM Deal", "Kanban", "export default { fetch: ['website'] }")[
			"problems"
		]
		self.assertEqual((problem["code"], problem["path"]), ("unknown_key", "fetch"))
		script = "export default { onOpen(page) { page.doc.status = 'Lost' } }"
		[problem] = customize.check_script("CRM Deal", "List", script)["problems"]
		self.assertEqual((problem["code"], problem["level"]), ("not_on_page", "error"))

	def test_save_refuses_a_row_read_the_rows_do_not_load(self):
		script = LIST_SCRIPT.replace("  fetch: ['website'],\n", "")
		result = customize.save_script("CRM Deal", "List", script)
		self.assertEqual((result["saved"], result["name"]), (False, None))
		self.assertEqual([p["code"] for p in result["problems"]], ["not_fetched"])
		self.assertFalse(frappe.db.exists("CRM Form Script", {"dt": "CRM Deal"}))

	def test_save_writes_a_row_of_the_view(self):
		for view, script in (("List", LIST_SCRIPT), ("Kanban", KANBAN_SCRIPT)):
			result = customize.save_script("CRM Deal", view, script)
			self.assertTrue(result["saved"], result["problems"])
			row = frappe.get_doc("CRM Form Script", result["name"])
			self.assertEqual((row.view, row.enabled), (view, 1))
			self.assertEqual(customize.get_script_context("CRM Deal", view)["script"]["name"], row.name)
		self.assertEqual(
			frappe.db.get_value("CRM Form Script", {"dt": "CRM Deal", "view": "Kanban"}, "summary"),
			"Shows counts notes, tasks. Card + adds note.",
		)

	def test_kanban_reads_the_list_scripts_fetch(self):
		card = "export default { columns: { status: { format: (value, row) => row.website } } }"
		self.assertFalse(customize.save_script("CRM Deal", "Kanban", card)["saved"])
		self.assertTrue(customize.save_script("CRM Deal", "List", LIST_SCRIPT)["saved"])
		self.assertTrue(customize.save_script("CRM Deal", "Kanban", card)["saved"])


class TestValidate(IntegrationTestCase):
	def test_insert_checks_page_scripts(self):
		self.assertRaises(frappe.ValidationError, insert_row, "Wrong page script", WRONG)
		row = insert_row("Good page script", GOOD)
		self.assertEqual(row.summary, "Hides tab 'emails' by condition.")

	def test_an_unchanged_script_saves_without_a_check(self):
		row = insert_row("Toggled page script", GOOD)
		frappe.db.set_value("CRM Form Script", row.name, "script", WRONG)
		row.reload()
		row.enabled = 0
		row.save()
		self.assertEqual(frappe.db.get_value("CRM Form Script", row.name, "enabled"), 0)


class TestOldScriptsUntouched(IntegrationTestCase):
	def test_old_scripts_save_and_toggle_as_before(self):
		for name, script in (("Old class row", CLASS_SCRIPT), ("Old setupForm row", SETUP_FORM)):
			row = insert_row(name, script)
			row.enabled = 0
			row.save()
			row.enabled = 1
			row.script = script + "\n"
			row.save()
			self.assertEqual(frappe.db.get_value("CRM Form Script", name, ["enabled", "summary"]), (1, None))

	def test_patch_deletes_the_standard_rows_and_keeps_copies(self):
		for name in delete_standard_form_scripts.STANDARD_ROWS:
			frappe.db.delete("CRM Form Script", name)
			insert_row(name, CLASS_SCRIPT, is_standard=1)
		insert_row("Forecasting Script copy", CLASS_SCRIPT)
		frappe.db.set_value("CRM Form Script", "Forecasting Script", "is_standard", 0)

		delete_standard_form_scripts.execute()
		delete_standard_form_scripts.execute()

		left = frappe.get_all(
			"CRM Form Script",
			filters={
				"name": ("in", (*delete_standard_form_scripts.STANDARD_ROWS, "Forecasting Script copy"))
			},
			pluck="name",
			order_by="name",
		)
		self.assertEqual(left, ["Forecasting Script", "Forecasting Script copy"])


@contextmanager
def no_node():
	"""A server without node: `which` finds nothing, and starting a process fails the test."""
	started = AssertionError("a checker process started")
	with (
		patch("crm.page_scripts.checker.shutil.which", return_value=None),
		patch("crm.page_scripts.checker.subprocess.run", side_effect=started) as run,
	):
		yield run


class TestExistingSites(IntegrationTestCase):
	"""What a site without node, or with old-format scripts only, gets."""

	def test_old_format_scripts_never_reach_the_checker(self):
		with no_node() as run, patch("crm.page_scripts.check.run_checker") as run_checker:
			for name, script in (("Old class", CLASS_SCRIPT), ("Old setupForm", SETUP_FORM)):
				for enabled in (1, 0):
					row = insert_row(f"{name} {enabled}", script, enabled=enabled)
					row.script = script + "\n// changed"
					row.save()
					self.assertIsNone(row.summary)
		run_checker.assert_not_called()
		run.assert_not_called()

	def test_a_new_format_save_without_node_is_refused(self):
		message = "Node.js is not installed on this server, so page scripts cannot be checked"
		with no_node():
			for enabled in (1, 0):
				with self.assertRaises(frappe.ValidationError) as raised:
					insert_row(f"Page script {enabled}", GOOD, enabled=enabled)
				self.assertEqual(str(raised.exception), message)
			[problem] = customize.check_script("CRM Deal", "Form", GOOD)["problems"]
			saved = customize.save_script("CRM Deal", "Form", GOOD)
		self.assertEqual(
			(problem["code"], problem["level"], problem["message"]), ("checker_unavailable", "error", message)
		)
		self.assertEqual((saved["saved"], saved["name"], saved["problems"]), (False, None, [problem]))

	def test_system_writes_save_page_scripts_without_the_checker(self):
		for flag in ("in_install", "in_migrate", "in_patch", "in_fixtures"):
			with no_node() as run, patch.dict(frappe.local.flags, {flag: True}):
				row = insert_row(f"Synced page script {flag}", WRONG, summary="stale")
			self.assertIsNone(row.summary, flag)
			run.assert_not_called()

	def test_a_data_import_is_checked(self):
		with patch.dict(frappe.local.flags, {"in_import": True}):
			self.assertRaises(frappe.ValidationError, insert_row, "Imported wrong script", WRONG)
			row = insert_row("Imported page script", GOOD)
		self.assertEqual(row.summary, "Hides tab 'emails' by condition.")

	def test_a_changed_script_from_a_system_write_drops_its_summary(self):
		row = insert_row("Synced then changed", GOOD)
		self.assertTrue(row.summary)
		with no_node(), patch.dict(frappe.local.flags, {"in_migrate": True}):
			row.script = GOOD.replace("Lost", "Won")
			row.save()
		self.assertIsNone(row.summary)
