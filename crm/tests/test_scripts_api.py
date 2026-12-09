import json
from contextlib import contextmanager
from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from crm.api import scripts
from crm.fcrm.doctype.crm_products.crm_products import create_product_details_script
from crm.fcrm.doctype.erpnext_crm_settings.erpnext_crm_settings import get_crm_form_script
from crm.fcrm.doctype.fcrm_settings.fcrm_settings import create_forecasting_script
from crm.install import add_default_scripts
from crm.page_scripts.check import ScriptCheck
from crm.page_scripts.names import SiteNames
from crm.page_scripts.source import is_page_script
from crm.page_scripts.test_checker import require_node
from crm.tests.test_record_api import AgentApiRules

GOOD = "export default {\n  tabs: { emails: { hidden: (page) => page.doc.status === 'Lost' } },\n}"
WRONG = "export default { tabs: { email: { hidden: true } } }"
CLASS_SCRIPT = "class CRMDeal {\n  onRender() {}\n}"
SETUP_FORM = "function setupForm({ doc }) {\n  return { actions: [] }\n}"
NON_ADMIN = "page-scripts-test-user@example.com"
PAGES = ("CRM Deal", "CRM Lead", "CRM Organization")
JSON_BODY = ("keys", "properties", "handlers", "page")
# measured on the test site: Deal 3,186 (the generic page, with its products table), Lead 3,062,
# Organization 3,045
JSON_LIMIT = 3300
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
# measured on the test site: Deal List 5,132, Lead Kanban 3,287
LIST_LIMIT = 6000


def setUpModule():
	require_node()


def clear_rows(doctype: str = "CRM Deal"):
	frappe.db.delete("CRM Form Script", {"dt": doctype})


def insert_row(name: str, script: str, **values):
	row = {"doctype": "CRM Form Script", "name": name, "dt": "CRM Deal", "view": "Form", "script": script}
	return frappe.get_doc({**row, "enabled": 1, **values}).insert()


def compact_length(value) -> int:
	return len(json.dumps(value, separators=(",", ":")))


class TestScriptsApiRules(AgentApiRules, IntegrationTestCase):
	api_module = scripts
	methods = frozenset({"get_script_context", "check_script", "save_script"})
	reads = frozenset({"get_script_context"})
	reads_with_post = frozenset({"check_script"})

	def test_reads_do_not_write(self):
		insert_row("Old class for reads", CLASS_SCRIPT)
		writes = frappe.db.transaction_writes
		scripts.get_script_context("CRM Deal", "Form")
		scripts.check_script("CRM Deal", "Form", GOOD)
		for view, script in (("List", LIST_SCRIPT), ("Kanban", KANBAN_SCRIPT)):
			scripts.get_script_context("CRM Deal", view)
			scripts.check_script("CRM Deal", view, script)
		self.assertEqual(frappe.db.transaction_writes, writes)


class TestPermission(IntegrationTestCase):
	def test_only_system_manager(self):
		if not frappe.db.exists("User", NON_ADMIN):
			user = frappe.get_doc({"doctype": "User", "email": NON_ADMIN, "first_name": "Scripts"}).insert()
			user.add_roles("Sales Manager")
		with self.set_user(NON_ADMIN):
			for call in (
				lambda: scripts.get_script_context("CRM Deal", "Form"),
				lambda: scripts.check_script("CRM Deal", "Form", GOOD),
				lambda: scripts.save_script("CRM Deal", "Form", GOOD),
			):
				self.assertRaises(frappe.PermissionError, call)


class TestGetScriptContext(IntegrationTestCase):
	def test_contract(self):
		clear_rows()
		insert_row("Site page script", GOOD)
		insert_row("Old class", CLASS_SCRIPT)
		context = scripts.get_script_context("CRM Deal", "Form")
		self.assertEqual(
			set(context),
			{"rules", "keys", "properties", "handlers", "page", "doc", "script", "other_scripts"},
		)
		self.assertEqual(context["script"], {"name": "Site page script", "script": GOOD})
		[other] = context["other_scripts"]
		self.assertEqual(set(other), {"name", "format", "is_standard", "enabled", "summary"})
		self.assertEqual(
			(other["format"], other["summary"]), ("old", "Old-format script: Class CRMDeal (onRender).")
		)

	def test_the_deal_has_the_generic_page(self):
		deal = scripts.get_script_context("CRM Deal", "Form")
		self.assertEqual(deal["keys"]["header"]["builtin"], [])
		self.assertEqual(deal["keys"]["tabs"]["builtinTakes"], ["hidden", "label", "icon"])
		self.assertIn("details", deal["keys"]["tabs"]["builtin"])
		self.assertIn("connections", deal["keys"]["panelSections"]["builtin"])
		self.assertIn("products", deal["keys"]["fields"]["tables"])

	def test_only_tables_the_page_draws(self):
		tables = scripts.get_script_context("CRM Deal", "Form")["keys"]["fields"]["tables"]
		self.assertIn("products", tables)
		self.assertNotIn("rolling_responses", tables)
		self.assertNotIn("status_change_log", tables)
		script = (
			"export default { fields: { 'status_change_log.log_owner': { hidden: (page) => !page.isNew } } }"
		)
		self.assertEqual(scripts.check_script("CRM Deal", "Form", script)["problems"], [])

	def test_add_with_says_how_to_add_an_item(self):
		keys = scripts.get_script_context("CRM Deal", "Form")["keys"]
		self.assertNotIn("notHere", keys["quickActions"])
		self.assertEqual(keys["quickActions"]["addWith"], "label+run or label+items")
		self.assertEqual(keys["tabs"]["addWith"], "label+linkedList or label+render")

	def test_leaves_out_what_only_crm_files_set(self):
		context = scripts.get_script_context("CRM Deal", "Form")
		self.assertNotIn("timelineRows", context["keys"])
		self.assertEqual(context["keys"]["activityTabs"]["names"], ["calls", "tasks", "notes"])
		listed = {name for names in context["properties"]["tab"] for name in names.split(",")}
		self.assertNotIn("component", listed)
		self.assertEqual(context["properties"]["tab"]["label,icon"], "string")
		self.assertEqual(context["handlers"]["afterSave"], "(page, changed)")

	def test_list_view_has_its_own_keys_and_page(self):
		context = scripts.get_script_context("CRM Deal", "List")
		self.assertEqual(
			list(context["keys"]),
			["header", "rowActions", "bulkActions", "columns", "switches", "emptyState", "create", "fetch"],
		)
		self.assertIn("selection", context["page"])
		self.assertNotIn("doc", context)
		self.assertFalse(any("save" in names.split(",") for names in context["page"]))
		self.assertEqual(context["properties"]["rowAction"]["hidden"], "boolean|fn(page, row)")

	def test_list_context_lists_the_row_fields(self):
		context = scripts.get_script_context("CRM Deal", "List")
		self.assertEqual(
			set(context),
			{"rules", "keys", "properties", "handlers", "page", "row", "script", "other_scripts"},
		)
		row = context["row"]
		self.assertEqual(list(row), ["note", "loaded", "fetch"])
		loaded, fetch = row["loaded"].split(","), row["fetch"].split(",")
		self.assertIn("name", loaded)
		self.assertIn("status:Link CRM Deal Status", loaded)
		self.assertIn("website:Data", fetch)
		self.assertNotIn("products:Table CRM Products", fetch)
		self.assertTrue(any("fetch" in rule for rule in context["rules"]))
		self.assertFalse(any("table rows" in rule for rule in context["rules"]))

	def test_kanban_context_names_counts_and_card_actions(self):
		context = scripts.get_script_context("CRM Lead", "Kanban")
		keys = context["keys"]
		self.assertEqual(list(keys), ["columns", "counts", "cardActions"])
		self.assertEqual(keys["counts"]["names"], ["emails", "comments", "notes", "tasks"])
		self.assertEqual(keys["cardActions"]["names"], ["note", "task", "call"])
		self.assertEqual(context["handlers"], {})
		self.assertNotIn("page", context)
		self.assertIn("_note_count", context["row"]["loaded"].split(","))
		self.assertIn("List page script", context["row"]["note"])

	def test_list_and_kanban_contexts_are_within_budget(self):
		for doctype, view in (
			("CRM Deal", "List"),
			("CRM Lead", "List"),
			("CRM Deal", "Kanban"),
			("CRM Lead", "Kanban"),
		):
			context = scripts.get_script_context(doctype, view)
			body = {key: context.get(key) for key in ("rules", *JSON_BODY, "row")}
			self.assertLessEqual(compact_length(body), LIST_LIMIT, (doctype, view))


class TestContextForms(IntegrationTestCase):
	def test_rules_come_first_and_are_short(self):
		context = scripts.get_script_context("CRM Deal", "Form")
		self.assertEqual(next(iter(context)), "rules")
		self.assertTrue(all(isinstance(rule, str) for rule in context["rules"]))
		self.assertLessEqual(len(json.dumps(context["rules"])), 1000)
		self.assertTrue(any("save_script" in rule for rule in context["rules"]))

	def test_a_rule_keeps_values_from_table_rows_on_row_add_and_remove(self):
		rules = scripts.get_script_context("CRM Deal", "Form")["rules"]
		[rule] = [rule for rule in rules if "table rows" in rule]
		for name in ("onRowAdd", "onRowRemove", "onChange"):
			self.assertIn(name, rule)

	def test_json_form_is_within_budget(self):
		for doctype in PAGES:
			context = scripts.get_script_context(doctype, "Form")
			body = {key: context[key] for key in JSON_BODY}
			self.assertLessEqual(len(json.dumps(body, separators=(",", ":"))), JSON_LIMIT, doctype)

	def test_doc_fields_are_within_their_own_budget(self):
		for doctype in PAGES:
			doc = scripts.get_script_context(doctype, "Form")["doc"]
			self.assertLessEqual(len(json.dumps(doc, separators=(",", ":"))), DOC_LIMIT, doctype)


class TestDocFields(IntegrationTestCase):
	def get_doc(self, doctype: str = "CRM Deal") -> dict:
		with patch.object(SiteNames, "layouts", DEAL_LAYOUTS):
			return scripts.get_script_context(doctype, "Form")["doc"]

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
		for doc in (self.get_doc(), scripts.get_script_context("CRM Organization", "Form")["doc"]):
			self.assertNotIn("phone", doc["note"])
			self.assertTrue(any(place.startswith("tab details") for place in doc))


class TestDoctypeWithoutPage(IntegrationTestCase):
	def test_an_unknown_doctype_names_the_close_ones_and_the_record_pages(self):
		for call in (
			lambda: scripts.get_script_context("Organization", "Form"),
			lambda: scripts.check_script("Organization", "Form", GOOD),
			lambda: scripts.save_script("Organization", "Form", GOOD),
		):
			with self.assertRaises(frappe.DoesNotExistError) as raised:
				call()
			message = str(raised.exception)
			self.assertIn("'Organization' has no record page in CRM. Did you mean CRM Organization", message)
			self.assertIn("Record pages: CRM Organization, Contact, CRM Lead, CRM Deal,", message)

	def test_the_doctype_is_escaped_in_the_message(self):
		with self.assertRaises(frappe.DoesNotExistError) as raised:
			scripts.check_script("<img src=x onerror=alert(1)>", "Form", GOOD)
		self.assertIn("'&lt;img src=x onerror=alert(1)&gt;' has no record page", str(raised.exception))

	def test_a_child_table_has_no_page(self):
		self.assertRaises(frappe.DoesNotExistError, scripts.save_script, "CRM Products", "Form", GOOD)
		self.assertFalse(frappe.db.exists("CRM Form Script", {"dt": "CRM Products"}))
		self.assertIn("rules", scripts.get_script_context("Contact", "Form"))


class TestCheckAndSave(IntegrationTestCase):
	def test_check_contract(self):
		result = scripts.check_script("CRM Deal", "Form", WRONG)
		self.assertEqual(set(result), {"problems", "summary"})
		[problem] = result["problems"]
		self.assertLessEqual({"level", "path", "code", "message", "known"}, set(problem))
		self.assertIsInstance(result["summary"], str)

	def test_save_refuses_errors(self):
		clear_rows()
		result = scripts.save_script("CRM Deal", "Form", WRONG)
		self.assertEqual((result["saved"], result["name"]), (False, None))
		self.assertFalse(frappe.db.exists("CRM Form Script", {"dt": "CRM Deal"}))

	def test_save_refuses_arguments_the_method_does_not_match(self):
		clear_rows()
		call = "export default {{ async onOpen(page) {{ await page.call('crm.api.scripts.check_script', {0}) }} }}"
		result = scripts.save_script("CRM Deal", "Form", call.format("{ deal: page.doc.name }"))
		self.assertEqual((result["saved"], result["name"]), (False, None))
		[problem] = result["problems"]
		self.assertEqual((problem["code"], problem["level"]), ("method_arguments", "error"))
		self.assertEqual(problem["known"], ["doctype", "view", "script"])
		self.assertIn("'crm.api.scripts.check_script' takes (doctype: str, view: ", problem["message"])
		self.assertIn("Missing: doctype, view, script. Not taken: deal.", problem["message"])
		self.assertFalse(frappe.db.exists("CRM Form Script", {"dt": "CRM Deal"}))
		fixed = "{ doctype: page.doctype, view: 'Form', script: '' }"
		self.assertTrue(scripts.save_script("CRM Deal", "Form", call.format(fixed))["saved"])

	def test_save_creates_then_updates_the_site_script(self):
		clear_rows()
		standard = insert_row("Standard old", CLASS_SCRIPT, is_standard=1)
		old = insert_row("Custom old", SETUP_FORM)
		first = scripts.save_script("CRM Deal", "Form", GOOD)
		self.assertEqual(set(first), {"saved", "name", "summary", "problems"})
		self.assertTrue(first["saved"])
		second = scripts.save_script("CRM Deal", "Form", GOOD.replace("Lost", "Won"))
		self.assertEqual(first["name"], second["name"])
		row = frappe.get_doc("CRM Form Script", first["name"])
		self.assertEqual((row.enabled, row.summary), (1, "Hides tab 'emails' by condition."))
		self.assertIn("Won", row.script)
		for unchanged in (standard, old):
			self.assertEqual(
				str(frappe.db.get_value("CRM Form Script", unchanged.name, "modified")),
				str(unchanged.modified),
			)

	def test_several_custom_rows_pick_enabled_then_oldest(self):
		clear_rows()
		insert_row("A disabled", GOOD, enabled=0)
		insert_row("B enabled", GOOD)
		insert_row("C enabled", GOOD)
		context = scripts.get_script_context("CRM Deal", "Form")
		self.assertEqual(context["script"]["name"], "B enabled")
		self.assertEqual({o["name"] for o in context["other_scripts"]}, {"A disabled", "C enabled"})
		self.assertEqual(scripts.save_script("CRM Deal", "Form", GOOD)["name"], "B enabled")


class TestListAndKanban(IntegrationTestCase):
	def setUp(self):
		clear_rows()

	def test_check_refuses_another_views_keys_and_page(self):
		[problem] = scripts.check_script("CRM Deal", "Kanban", "export default { fetch: ['website'] }")[
			"problems"
		]
		self.assertEqual((problem["code"], problem["path"]), ("unknown_key", "fetch"))
		script = "export default { onOpen(page) { page.doc.status = 'Lost' } }"
		[problem] = scripts.check_script("CRM Deal", "List", script)["problems"]
		self.assertEqual((problem["code"], problem["level"]), ("not_on_page", "error"))

	def test_save_refuses_a_row_read_the_rows_do_not_load(self):
		script = LIST_SCRIPT.replace("  fetch: ['website'],\n", "")
		result = scripts.save_script("CRM Deal", "List", script)
		self.assertEqual((result["saved"], result["name"]), (False, None))
		self.assertEqual([p["code"] for p in result["problems"]], ["not_fetched"])
		self.assertFalse(frappe.db.exists("CRM Form Script", {"dt": "CRM Deal"}))

	def test_save_writes_a_row_of_the_view(self):
		for view, script in (("List", LIST_SCRIPT), ("Kanban", KANBAN_SCRIPT)):
			result = scripts.save_script("CRM Deal", view, script)
			self.assertTrue(result["saved"], result["problems"])
			row = frappe.get_doc("CRM Form Script", result["name"])
			self.assertEqual((row.view, row.enabled), (view, 1))
			self.assertEqual(scripts.get_script_context("CRM Deal", view)["script"]["name"], row.name)
		self.assertEqual(
			frappe.db.get_value("CRM Form Script", {"dt": "CRM Deal", "view": "Kanban"}, "summary"),
			"Shows counts notes, tasks. Card + adds note.",
		)

	def test_kanban_reads_the_list_scripts_fetch(self):
		card = "export default { columns: { status: { format: (value, row) => row.website } } }"
		self.assertFalse(scripts.save_script("CRM Deal", "Kanban", card)["saved"])
		self.assertTrue(scripts.save_script("CRM Deal", "List", LIST_SCRIPT)["saved"])
		self.assertTrue(scripts.save_script("CRM Deal", "Kanban", card)["saved"])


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
			[problem] = scripts.check_script("CRM Deal", "Form", GOOD)["problems"]
			saved = scripts.save_script("CRM Deal", "Form", GOOD)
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


STANDARD_ROWS = {
	"Product Details Script for CRM Deal": "CRM Deal",
	"Product Details Script for CRM Lead": "CRM Lead",
	"Forecasting Script": "CRM Deal",
	"Create Quotation from CRM Deal": "CRM Deal",
}


def sync_standard_rows():
	"""What install and migrate run, plus the ERPNext CRM Settings save that creates Create Quotation."""
	create_product_details_script("CRM Deal")
	create_product_details_script("CRM Lead")
	create_forecasting_script()
	frappe.get_single("ERPNext CRM Settings").create_crm_form_script()


class TestStandardRows(IntegrationTestCase):
	def setUp(self):
		clear_rows()
		clear_rows("CRM Lead")

	def test_standard_rows_are_clean_page_scripts_with_a_summary(self):
		sync_standard_rows()
		for name, doctype in STANDARD_ROWS.items():
			row = frappe.get_doc("CRM Form Script", name)
			self.assertEqual((row.dt, row.view, row.is_standard, row.enabled), (doctype, "Form", 1, 1), name)
			self.assertTrue(is_page_script(row.script), name)
			check = ScriptCheck(doctype, "Form", row.script).run()
			self.assertEqual(check.problems, [], name)
			self.assertEqual(row.summary, check.summary, name)
		others = {row["name"]: row for row in scripts.get_script_context("CRM Deal")["other_scripts"]}
		self.assertEqual(others["Forecasting Script"]["format"], "page")
		self.assertTrue(others["Forecasting Script"]["summary"])

	def test_an_old_standard_row_gets_the_new_text_and_keeps_enabled(self):
		for name, doctype in STANDARD_ROWS.items():
			insert_row(name, CLASS_SCRIPT, dt=doctype, is_standard=1, enabled=0)
		sync_standard_rows()
		modified = {}
		for name in STANDARD_ROWS:
			row = frappe.get_doc("CRM Form Script", name)
			self.assertEqual((is_page_script(row.script), row.enabled), (True, 0), name)
			modified[name] = row.modified
		sync_standard_rows()
		for name in STANDARD_ROWS:
			self.assertEqual(frappe.db.get_value("CRM Form Script", name, "modified"), modified[name], name)

	def test_a_site_row_is_left_alone(self):
		insert_row("Forecasting Script", CLASS_SCRIPT)
		insert_row("Forecasting Script copy", CLASS_SCRIPT, enabled=0)
		sync_standard_rows()
		for name in ("Forecasting Script", "Forecasting Script copy"):
			row = frappe.get_doc("CRM Form Script", name)
			self.assertEqual((row.script, row.is_standard), (CLASS_SCRIPT, 0), name)

	def test_migrate_updates_create_quotation_only_when_the_row_exists(self):
		add_default_scripts()
		self.assertFalse(frappe.db.exists("CRM Form Script", "Create Quotation from CRM Deal"))
		insert_row("Create Quotation from CRM Deal", CLASS_SCRIPT, is_standard=1)
		add_default_scripts()
		script = frappe.db.get_value("CRM Form Script", "Create Quotation from CRM Deal", "script")
		self.assertEqual(script, get_crm_form_script())

	def test_reset_writes_the_new_create_quotation_text(self):
		settings = frappe.get_single("ERPNext CRM Settings")
		self.assertFalse(settings.reset_erpnext_form_script())
		insert_row("Create Quotation from CRM Deal", CLASS_SCRIPT, is_standard=1)
		self.assertTrue(settings.reset_erpnext_form_script())
		self.assertTrue(is_page_script(get_crm_form_script()))

	def test_standard_rows_are_written_without_node(self):
		with no_node() as run:
			sync_standard_rows()
		run.assert_not_called()
		for name in STANDARD_ROWS:
			row = frappe.get_doc("CRM Form Script", name)
			self.assertEqual((is_page_script(row.script), row.summary), (True, None), name)
