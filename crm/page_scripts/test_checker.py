import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase
from frappe.tests.utils import whitelist_for_tests

from crm.page_scripts.apps import MAX_COMMANDS, PageApps, describe_commands, merge_views
from crm.page_scripts.check import MAX_SCRIPT_LENGTH, ScriptCheck
from crm.page_scripts.checker import CHECKER_PATH, CHECKER_TIMEOUT, run_checker
from crm.page_scripts.context import get_doctype_views
from crm.page_scripts.names import get_record_file_paths
from crm.page_scripts.schema import load_schema
from crm.page_scripts.source import is_page_script

HERE = os.path.dirname(__file__)
FIXTURES = os.path.join(HERE, "test_fixtures")
TASK_DOCTYPES = {8: "CRM Organization"}
HERE_MODULE = "crm.page_scripts.test_checker"
REPOSITORY = os.path.dirname(os.path.dirname(HERE))
NODE_MISSING = "these tests need node on PATH: the page script checker runs with node"
REBUILD = "the checker bundle is out of date: run `yarn build:checker` in frontend/ and commit the result"


def setUpModule():
	require_node()


def require_node():
	"""Fail the module's tests once, with a clear message, when node is not on PATH."""
	if not shutil.which("node"):
		raise RuntimeError(NODE_MISSING)


@whitelist_for_tests()
def update_record(doctype: str, name: str, note: str | None = None) -> dict:
	return {}


@whitelist_for_tests()
def close_record(doctype: str, name: str, reason: str):
	pass


@whitelist_for_tests()
def update_records(doctype: str, names: list[str]):
	pass


@whitelist_for_tests()
def take_anything(doctype: str, **kwargs):
	pass


@whitelist_for_tests()
def read_form_dict():
	pass


def read(*path: str) -> str:
	with open(os.path.join(*path)) as file:
		return file.read()


def codes(check: ScriptCheck) -> list[tuple[str, str]]:
	return [(p["code"], p["path"]) for p in check.problems]


def check(script: str, doctype: str = "CRM Deal", view: str = "Form") -> ScriptCheck:
	return ScriptCheck(doctype, view, script).run()


class TestDetection(IntegrationTestCase):
	def test_follows_the_frontend_rule(self):
		"""The detection cases of parity_cases.json, which pageScriptsParity.test.js runs too."""
		for case in json.loads(read(HERE, "parity_cases.json"))["detection"]:
			text, times = case.get("repeat", ("", 0))
			self.assertEqual(
				is_page_script(text * times + case["source"]), case["isPageScript"], case["name"]
			)
		self.assertFalse(is_page_script("function setupForm() {}"))
		self.assertFalse(is_page_script(None))


class TestParityWithRuntime(IntegrationTestCase):
	"""The checker gives the codes the runtime gives for parity_cases.json (pageScriptsParity.test.js)."""

	def test_every_case(self):
		parity = json.loads(read(HERE, "parity_cases.json"))
		for case in parity["cases"]:
			result = run_checker(
				{
					"mode": "check",
					"source": case["script"],
					"schema": load_schema(),
					"doctype": "CRM Deal",
					"view": case.get("view", "Form"),
					"page": case["page"],
					"knownNames": parity["knownNames"],
					"docFields": parity["docFields"],
					"tables": parity["tables"],
					"commands": parity["commands"],
				}
			)
			got = [[p["code"], p["path"]] for p in result["problems"]]
			self.assertEqual(got, case["codes"], case["name"])


class TestFixtures(IntegrationTestCase):
	def test_demo_scripts_are_clean(self):
		for doctype, file in (("CRM Deal", "crm_deal.js"), ("CRM Organization", "crm_organization.js")):
			result = check(read(FIXTURES, "demo", file), doctype)
			self.assertEqual(result.problems, [], file)
			self.assertTrue(result.summary)

	def test_wrong_lead_script_gives_the_runtime_codes(self):
		result = check(read(FIXTURES, "demo", "crm_lead_wrong.js"), "CRM Lead")
		self.assertEqual(
			codes(result),
			[
				("unknown_key", "heading"),
				("unknown_item", "tabs.email"),
				("unknown_item", "panelSections.details"),
				("unknown_property", "fields.lead_name.required"),
				("unknown_command", "page.goto"),
			],
		)
		self.assertTrue(all(p.get("line") for p in result.problems))

	def test_class_script_is_old_format(self):
		self.assertFalse(is_page_script(read(FIXTURES, "demo", "crm_deal_class.js")))

	def test_tasks_one_to_ten_pass(self):
		for number in range(1, 11):
			doctype = TASK_DOCTYPES.get(number, "CRM Deal")
			result = check(read(FIXTURES, "tasks", f"task_{number:02}.js"), doctype)
			self.assertEqual(result.problems, [], f"task {number}")


class TestCheckerOnlyCodes(IntegrationTestCase):
	def test_default_export(self):
		self.assertEqual(codes(check("class CRMDeal {}")), [("no_default_export", "")])
		self.assertEqual(codes(check("export default makeScript()")), [("no_default_export", "")])

	def test_syntax_has_a_line(self):
		[problem] = check("export default {\n  tabs: {\n}").problems
		self.assertEqual((problem["code"], problem["line"]), ("syntax", 3))

	def test_imports_are_a_syntax_error(self):
		self.assertEqual(codes(check("import x from 'y'\nexport default {}")), [("syntax", "")])

	def test_too_long(self):
		script = "export default {}\n" + "//" + "x" * MAX_SCRIPT_LENGTH
		self.assertEqual(codes(check(script)), [("too_long", "")])

	def test_list_and_kanban_views_are_checked(self):
		script = """export default {
  rowActions: { copy: { label: 'Copy', hidden: (page, row) => !row.name, run: (page, row) => page.open('CRM Deal', row.name) } },
  switches: { open: { label: 'Open only', filters: { status: 'Open' }, default: true } },
  fetch: ['status'],
}"""
		self.assertEqual(check(script, view="List").problems, [])
		self.assertEqual(
			codes(check("export default { counts: ['likes'], tabs: {} }", view="Kanban")),
			[("unknown_item", "counts"), ("unknown_key", "tabs")],
		)

	def test_doc_fields(self):
		script = """export default {
  onOpen(page) {
    page.doc.no_such_field = 1
    const x = page.doc['other_missing']
    const { doc } = page
    doc.third_missing
    const { status, fourth_missing } = page.doc
    page.doc.name, page.doc.status, page.doc[x]
  },
}"""
		problems = {p["path"]: p["level"] for p in check(script).problems}
		self.assertEqual(
			problems,
			{
				"page.doc.no_such_field": "error",
				"page.doc.other_missing": "warning",
				"page.doc.third_missing": "error",
				"page.doc.fourth_missing": "error",
			},
		)

	def test_a_name_reused_for_something_else_is_not_the_doc(self):
		script = """export default {
  onOpen(page) { const doc = page.doc; doc.status },
  afterSave(page) { const doc = { anything: 1 }; doc.anything },
}"""
		self.assertEqual(check(script).problems, [])

	def test_table_and_field_commands(self):
		script = """export default {
  onOpen(page) {
    page.rows('products'); page.rows('items')
    page.fields.setError('closed_date', 'x'); page.fields.focus('closed_dat')
  },
}"""
		self.assertEqual(
			codes(check(script)), [("unknown_field", "page.rows"), ("unknown_field", "page.doc.closed_dat")]
		)

	def test_computed_values_are_not_guessed(self):
		script = """const label = makeLabel()
export default { header: { a: { label, run: someFunction } }, tabs: makeTabs() }"""
		self.assertEqual(check(script).problems, [])


class TestTabNames(IntegrationTestCase):
	def test_unknown_tabs_are_refused_and_comments_is_a_desktop_tab(self):
		script = "export default { beforeSave(page) { page.tabs.activate('comments'); page.tabs.activate('dta') } }"
		problems = check(script).problems
		self.assertEqual([(p["code"], p["level"]) for p in problems], [("unknown_tab", "error")])
		self.assertIn("No tab 'dta' on the CRM Deal page", problems[0]["message"])
		for problem in problems:
			self.assertIn("Tabs: details, activity, emails,", problem["message"])
			self.assertIn("details", problem["known"])
			self.assertIn("comments", problem["known"])

	def test_desktop_script_and_phone_guarded_tabs_pass(self):
		script = """export default {
  tabs: { mine: { label: 'Mine', render: (h) => h('div') } },
  beforeSave(page) {
    page.tabs.activate('details'); page.tabs.activate('mine'); page.tabs.activate(page.state.tab)
    if (page.isPhone) page.tabs.activate('comments')
    page.tabs.activate(page.isPhone ? 'comments' : 'details')
  },
}"""
		self.assertEqual(check(script).problems, [])

	def test_details_is_a_desktop_tab_on_the_generic_page(self):
		script = "export default { onOpen(page) { page.tabs.activate('details') } }"
		self.assertEqual(check(script, "CRM Organization").problems, [])


class TestAppItems(IntegrationTestCase):
	def test_a_site_script_may_hide_and_order_what_the_app_adds(self):
		script = """export default {
  order: { tabs: ['quotations', 'activity'], panelSections: ['contacts_section', 'sla'] },
  tabs: { quotations: { hidden: true }, whatsapp: { hidden: true } },
  panelSections: { next_step: { hidden: true }, connections: { hidden: true } },
}"""
		self.assertEqual(check(script).problems, [])

	def test_what_customize_page_writes_passes(self):
		script = """export default {
  order: { quickActions: ['print', 'email', 'call'], panelSections: ['sla', 'people', 'contacts_section'] },
  tabs: { comments: { hidden: false } },
  quickActions: { copy_link: { hidden: true }, website: { hidden: true }, followUp: { hidden: true } },
  panelSections: {
    contacts_section: { collapsed: true, sticky: true },
    sla: { hidden: true },
    people: { sticky: false },
  },
}"""
		self.assertEqual(check(script).problems, [])
		self.assertEqual(
			codes(check("export default { panelSections: { people: { sticky: 1 } } }"))[0][1],
			"panelSections.people.sticky",
		)
		self.assertEqual(
			codes(check("export default { panelSections: { contacts_section: { collapsed: 'yes' } } }"))[0][
				1
			],
			"panelSections.contacts_section.collapsed",
		)

	def test_a_doctype_name_never_reaches_outside_the_doctypes_folder(self):
		self.assertEqual(get_record_file_paths("../../../etc/passwd"), [])
		self.assertTrue(
			get_record_file_paths("CRM Deal")[0].endswith("/crm/crm_pages/doctypes/crm_deal/record.js")
		)


class TestAppCommands(IntegrationTestCase):
	"""page.<app>.<command>(args): commands from the installed apps' crm_pages/commands.js."""

	def check_onopen(self, body: str, doctype: str = "CRM Lead") -> list[dict]:
		return check(f"export default {{\n  onOpen(page) {{ {body} }},\n}}", doctype).problems

	def test_crm_commands_are_known(self):
		self.assertEqual(self.check_onopen("page.crm.openSettings({ page: 'telephony' })"), [])
		self.assertEqual(self.check_onopen("page.crm.openSettings()"), [])

	def test_a_command_the_app_does_not_have_names_the_app_s_commands(self):
		[problem] = self.check_onopen("page.crm.openSetings()")
		self.assertEqual((problem["code"], problem["path"]), ("unknown_command", "page.crm.openSetings"))
		self.assertIn("page.crm has openSettings", problem["message"])
		self.assertEqual(problem["known"], ["crm.openSettings"])

	def test_a_wrong_argument_name(self):
		[problem] = self.check_onopen("page.crm.openSettings({ pag: 'telephony' })")
		self.assertEqual((problem["code"], problem["path"]), ("method_arguments", "page.crm.openSettings"))
		self.assertIn("no argument 'pag'; it takes ({page?})", problem["message"])

	def test_arguments_are_one_object_of_named_arguments(self):
		[problem] = self.check_onopen("page.crm.openSettings('telephony')")
		self.assertEqual(problem["code"], "method_arguments")
		self.assertIn("one object of named arguments", problem["message"])
		# a variable may hold the object: not checked
		self.assertEqual(self.check_onopen("const args = {}; page.crm.openSettings(args)"), [])

	def test_an_app_that_is_not_installed_is_unknown(self):
		request = {
			"mode": "check",
			"source": "export default { onOpen(page) { page.telephony.makeCall({ number: '1' }) } }",
			"schema": load_schema(),
			"doctype": "CRM Lead",
			"view": "Form",
			"page": "generic",
			"knownNames": {"fields": []},
			"docFields": [],
			"tables": [],
			"commands": {"crm": {"openSettings": {"args": "({page?})", "doc": ""}}},
		}
		[problem] = run_checker(request)["problems"]
		self.assertEqual((problem["code"], problem["path"]), ("unknown_command", "page.telephony"))
		self.assertIn("crm", problem["known"])
		[problem] = run_checker({**request, "otherApps": ["telephony"]})["problems"]
		self.assertEqual(
			problem["message"], "page.telephony: the telephony app is not installed on this site"
		)

	def test_a_command_of_another_view_is_not_on_this_page(self):
		request = {
			"mode": "check",
			"source": "export default { onOpen(page) { page.whatsapp.openChat() } }",
			"schema": load_schema(),
			"doctype": "CRM Lead",
			"view": "List",
			"page": "generic",
			"knownNames": {"fields": []},
			"docFields": [],
			"tables": [],
			"rowFields": [],
			"commands": {"whatsapp": {"openChat": {"args": "()", "doc": "", "views": ["Form"]}}},
		}
		[problem] = run_checker(request)["problems"]
		self.assertEqual((problem["code"], problem["level"]), ("not_on_page", "error"))

	def test_reads_installed_apps_only_in_installed_order(self):
		apps = PageApps()
		installed = frappe.get_installed_apps()
		self.assertIn("crm", apps.apps)
		self.assertEqual(apps.apps, [app for app in installed if app in apps.apps])
		self.assertFalse(set(apps.other_apps) & set(installed))
		commands = apps.get_commands()
		self.assertEqual(
			commands["crm"]["openSettings"], {"args": "({page?})", "doc": "Open CRM settings, at a page."}
		)
		self.assertTrue(set(commands) <= set(installed))

	def test_reads_a_commands_file_without_running_it(self):
		source = (
			"import { x } from '@/y'\nexport default {\n"
			"  go: { args: '({to, why?})', doc: 'Go.', views: ['Form'], run: (page, { to }) => x(to) },\n"
			"  bare: { run() {} },\n  odd: 1,\n}"
		)
		self.assertEqual(
			run_checker({"mode": "commands", "source": source}),
			{
				"go": {"args": "({to, why?})", "doc": "Go.", "views": ["Form"]},
				"bare": {"args": "(args)", "doc": ""},
			},
		)

	def test_the_context_lists_at_most_max_commands(self):
		commands = {"app": {f"c{number}": {"args": "()", "doc": "Do."} for number in range(MAX_COMMANDS + 5)}}
		described, total = describe_commands(commands)
		self.assertEqual((len(described), total), (MAX_COMMANDS, MAX_COMMANDS + 5))
		self.assertEqual(described["app.c0"], "() Do.")

	def test_record_layers_put_the_doctype_s_owner_first(self):
		self.assertEqual(PageApps().get_layer_apps("CRM Lead")[:1], ["crm"])
		self.assertEqual(PageApps().get_layer_apps("No Such Doctype"), [])


class TestLayeredViews(IntegrationTestCase):
	"""views.json layers as record.js does: the doctype's owner, then the other installed apps in installed order."""

	def setUp(self):
		self.folder = tempfile.mkdtemp()
		self.addCleanup(shutil.rmtree, self.folder)
		real_path = frappe.get_app_path("crm", "crm_pages")

		# CRM's own files stay real; the other apps' folders live in the temp folder, so use names no bench app has
		def get_path(app, *parts):
			return os.path.join(real_path if app == "crm" else os.path.join(self.folder, app), *parts)

		for module in ("crm.page_scripts.apps", "crm.page_scripts.names", "crm.form_layout.app_layout"):
			patcher = patch(f"{module}.get_path", get_path)
			patcher.start()
			self.addCleanup(patcher.stop)

	def write(self, app: str, folder: str, views: dict, pages: tuple[str, ...] = ()):
		path = os.path.join(self.folder, app, "doctypes", folder)
		os.makedirs(os.path.join(path, "pages"))
		with open(os.path.join(path, "views.json"), "w") as file:
			json.dump(views, file)
		for page in pages:
			with open(os.path.join(path, "pages", f"{page}.js"), "w") as file:
				file.write("export default { component: () => import('./Page.vue') }\n")

	def installed(self, *apps: str):
		return patch.object(PageApps, "apps", list(apps))

	def test_merge_replaces_keys_and_merges_named_items_by_name(self):
		merged = merge_views(
			[
				{"record": "dialog", "views": ["list"], "tabs": {"a": {"when": "1"}, "b": {"when": "2"}}},
				{"views": ["list", "cards"], "tabs": {"b": {"when": "3"}, "c": {"when": "4"}}},
				{},
				{"panelSections": {"s": {"when": "5"}}, "default_view": "cards"},
			]
		)
		self.assertEqual(
			merged,
			{
				"record": "dialog",
				"views": ["list", "cards"],
				"default_view": "cards",
				"tabs": {"a": {"when": "1"}, "b": {"when": "3"}, "c": {"when": "4"}},
				"panelSections": {"s": {"when": "5"}},
			},
		)

	def test_another_app_layers_on_a_crm_doctype_after_crm(self):
		self.write(
			"first_app", "crm_lead", {"tabs": {"events": {"when": "never"}, "chat": {"when": "always"}}}
		)
		self.write("second_app", "crm_lead", {"tabs": {"chat": {"when": "calls"}}, "views": ["list"]})
		with self.installed("first_app", "crm", "second_app"):
			views = get_doctype_views("CRM Lead")
		self.assertEqual(views["views"], ["list"])
		self.assertEqual(
			views["tabs"],
			{
				"events": {"when": "never"},
				"whatsapp": {"when": "saved record, WhatsApp enabled for CRM"},
				"chat": {"when": "calls"},
			},
		)
		self.assertIn("next_step", views["panelSections"])

	def test_an_uninstalled_app_does_not_count(self):
		self.write("uninstalled_app", "crm_lead", {"record": "dialog"})
		with self.installed("crm"):
			self.assertNotIn("record", get_doctype_views("CRM Lead"))

	def test_the_owner_is_the_base_of_a_doctype_another_app_owns(self):
		self.write("frappe", "todo", {"record": "dialog", "views": ["list", "cards"]})
		self.write("first_app", "todo", {"views": ["list"]})
		with self.installed("first_app", "frappe"):
			self.assertEqual(PageApps().get_layer_apps("ToDo"), ["frappe", "first_app"])
			views = get_doctype_views("ToDo")
		self.assertEqual((views["record"], views["views"]), ("dialog", ["list"]))

	def test_the_check_reads_the_merged_tabs(self):
		self.write("first_app", "crm_lead", {"tabs": {"chat": {"when": "always"}}})
		script = "export default { onOpen(page) { page.tabs.activate('chat') } }"
		with self.installed("crm", "first_app"):
			self.assertNotIn("chat", str(check(script, "CRM Lead").problems))
		self.assertIn("chat", str(check(script, "CRM Lead").problems))

	def test_the_views_mode_checks_the_merged_result(self):
		self.write("first_app", "crm_lead", {"views": ["list", "grid"]})
		with self.installed("crm", "first_app"):
			views = PageApps().get_views("CRM Lead")
		[problem] = run_checker({"mode": "views", "doctype": "CRM Lead", "views": views})["problems"]
		self.assertIn('Unknown view type "grid"', problem["message"])

	def test_a_page_file_comes_from_the_app_that_sets_the_key_last(self):
		self.write("first_app", "todo", {"record": "tracker", "list": "board"}, pages=("tracker", "board"))
		self.write("second_app", "todo", {"list": "wall"}, pages=("other",))
		with self.installed("first_app", "second_app"):
			apps = PageApps()
			pages = apps.get_page_files("ToDo")
			views = apps.get_views("ToDo")
		self.assertEqual(pages, {"record": ["board", "tracker"], "list": ["other"]})
		self.assertEqual((views["record"], views["list"]), ("tracker", "wall"))
		request = {"mode": "views", "doctype": "ToDo", "views": views, "pages": pages}
		[problem] = run_checker(request)["problems"]
		self.assertEqual(problem["path"], "list")
		self.assertIn('No page file pages/wall.js beside the views.json that sets "list"', problem["message"])

	def test_the_views_mode_checks_page_keys(self):
		request = {"mode": "views", "doctype": "ToDo", "views": {"body": "card", "list": "dialog"}}
		problems = run_checker(request)["problems"]
		self.assertEqual(
			[(problem["path"], problem["message"]) for problem in problems],
			[
				("list", '"dialog" is only a value of "record"'),
				("body", '"body" needs "record": "dialog": it replaces the form in the record dialog'),
			],
		)
		dialog = {"mode": "views", "doctype": "FCRM Note", "views": {"record": "dialog", "body": "card"}}
		self.assertEqual(run_checker({**dialog, "pages": {"body": ["card"]}})["problems"], [])


class TestPromiseInValue(IntegrationTestCase):
	def test_a_promise_in_a_value_function_is_refused(self):
		script = """export default {
  header: {
    quote: { label: 'Quote', hidden: (page) => !page.call('frappe.client.get_count', { doctype: 'User' }), run: 'frappe.client.get' },
    more: { label: 'More', items: { ask: { label: async (page) => 'Ask', run: 'frappe.client.get' } } },
  },
  fields: { status: { read_only: (page) => page.dialog.confirm({ title: 'Sure?' }) } },
}"""
		problems = check(script).problems
		self.assertEqual(
			[(p["code"], p["path"]) for p in problems],
			[
				("promise_in_value", "header.quote.hidden"),
				("promise_in_value", "header.more.items.ask.label"),
				("promise_in_value", "fields.status.read_only"),
			],
		)
		self.assertIn("page.call returns a promise", problems[0]["message"])
		self.assertIn("Load the data in onOpen", problems[0]["message"])
		self.assertIn("keep it in page.state", problems[0]["message"])
		self.assertIn("an async function returns a promise", problems[1]["message"])

	def test_promises_in_handlers_and_state_in_values_pass(self):
		script = """export default {
  header: {
    quote: {
      label: 'Quote',
      hidden: (page) => !page.state.allowed,
      run: async (page) => { if (await page.dialog.confirm({ title: 'Sure?' })) await page.call('frappe.client.get_count', { doctype: 'User' }) },
    },
  },
  fields: { status: { onChange: async (page) => { page.state.allowed = await page.call('frappe.client.get_count', { doctype: 'User' }) } } },
  async onOpen(page) { page.state.allowed = await page.call('frappe.client.get_count', { doctype: 'User' }) },
}"""
		self.assertEqual(check(script).problems, [])


class TestStoredSettings(IntegrationTestCase):
	def test_a_plain_reqd_hidden_or_read_only_on_a_field_is_refused(self):
		script = """export default {
  fields: { mobile_no: { reqd: true }, website: { hidden: false }, 'products.qty': { read_only: true } },
}"""
		problems = check(script, "CRM Lead").problems
		self.assertEqual(
			[(p["code"], p["path"]) for p in problems],
			[
				("stored_setting", "fields.mobile_no.reqd"),
				("stored_setting", "fields.website.hidden"),
				("stored_setting", "fields.products.qty.read_only"),
			],
		)
		self.assertTrue(
			problems[0]["message"].startswith("'reqd: true' on 'mobile_no' is a field setting, not a script")
		)
		self.assertIn("Property Setter", problems[0]["message"])

	def test_conditions_layout_names_tabs_and_sections_pass(self):
		script = """export default {
  fields: { mobile_no: { reqd: (page) => page.doc.status === 'New', label: 'Mobile' }, details_section: { hidden: true } },
  tabs: { emails: { hidden: true } },
}"""
		self.assertEqual(check(script, "CRM Lead").problems, [])
		script = "export default { panelSections: { connections: { hidden: true } } }"
		self.assertEqual(check(script, "CRM Organization").problems, [])


class TestMethodPaths(IntegrationTestCase):
	def test_paths_must_be_whitelisted_methods(self):
		script = """export default {
  header: {
    good: { label: 'G', run: 'frappe.client.get' },
    missing: { label: 'M', run: 'crm.api.no_such_module.method' },
    private: { label: 'P', run: 'crm.page_scripts.methods.format_signature' },
  },
  async onOpen(page) { await page.call('not a path') },
}"""
		self.assertEqual(
			[(p["code"], p["path"]) for p in check(script).problems],
			[
				("unknown_method", "header.missing.run"),
				("unknown_method", "header.private.run"),
				("unknown_method", "page.call"),
			],
		)

	def test_a_path_to_anything_but_a_whitelisted_function_is_unknown(self):
		for path in ("crm.hooks.add_to_apps_screen", "crm.hooks", "crm.hooks.app_name"):
			script = f"export default {{ onOpen(page) {{ page.call('{path}') }} }}"
			[problem] = check(script).problems
			self.assertEqual((problem["code"], problem["path"]), ("unknown_method", "page.call"), path)
			self.assertIn("is not a whitelisted method", problem["message"])


def insert_api_script(api_method: str, disabled: int = 0) -> str:
	"""An API Server Script named `api_method`; the class's rollback removes it."""
	frappe.db.delete("Server Script", {"api_method": api_method})
	frappe.client_cache.delete_value("server_script_map")
	script = frappe.get_doc(
		doctype="Server Script",
		name=f"Page script test {api_method}",
		script_type="API",
		api_method=api_method,
		script="frappe.response['message'] = 'ok'",
		disabled=disabled,
	).insert()
	return script.name


class TestServerScriptNames(IntegrationTestCase):
	def setUp(self):
		# the rollback comes at the end of the class: drop the scripts an earlier test added
		frappe.db.delete("Server Script", {"name": ["like", "Page script test %"]})
		self.enterContext(self.enable_safe_exec())
		self.addCleanup(frappe.client_cache.delete_value, "server_script_map")

	def test_an_enabled_api_server_script_is_a_method(self):
		insert_api_script("deal_score")
		insert_api_script("crm.custom.score_deal")
		script = """export default {
  header: { a: { label: 'A', run: 'deal_score', input: [{ fieldname: 'x', fieldtype: 'Data' }] } },
  async onOpen(page) { await page.call('crm.custom.score_deal', { anything: 1 }) },
}"""
		self.assertEqual(check(script).problems, [])

	def test_a_disabled_or_unknown_name_is_unknown(self):
		insert_api_script("old_score", disabled=1)
		for name in ("old_score", "no_such_script"):
			[problem] = check(f"export default {{ onOpen(page) {{ page.call('{name}') }} }}").problems
			self.assertEqual((problem["code"], problem["path"]), ("unknown_method", "page.call"), name)
			self.assertIn("nor an enabled API Server Script", problem["message"])
		[problem] = check("export default { onOpen(page) { page.call('crm.api.no_such.method') } }").problems
		self.assertIn("no enabled API Server Script of that name", problem["message"])

	def test_a_script_is_unknown_while_server_scripts_are_off(self):
		insert_api_script("deal_score")
		with patch("crm.page_scripts.methods.is_safe_exec_enabled", return_value=False):
			[problem] = check("export default { onOpen(page) { page.call('deal_score') } }").problems
		self.assertEqual(problem["code"], "unknown_method")
		self.assertIn("server scripts are off", problem["message"])

	def test_a_whitelisted_path_still_has_its_signature_checked(self):
		insert_api_script("deal_score")
		[problem] = check(call_script("update_record", ", { deal: 1 }")).problems
		self.assertEqual(problem["code"], "method_arguments")

	def test_a_script_wins_over_a_python_method_of_the_same_path(self):
		# frappe.handler.execute_cmd runs the script first: its arguments are not checked
		insert_api_script(f"{HERE_MODULE}.update_record")
		self.assertEqual(check(call_script("update_record", ", { deal: 1 }")).problems, [])


class TestDynamicMethods(IntegrationTestCase):
	def test_a_method_name_built_at_run_time_is_a_warning(self):
		script = """const PATH = 'crm.api.' + 'x'
export default {
  header: { a: { label: 'A', run: `crm.api.${'x'}` }, b: { label: 'B', run: PATH } },
}"""
		problems = check(script).problems
		self.assertEqual(
			[(p["code"], p["path"], p["level"], p["line"]) for p in problems],
			[
				("dynamic_method", "header.a.run", "warning", 3),
				("dynamic_method", "header.b.run", "warning", 3),
			],
		)
		self.assertIn("cannot be checked: use a string literal", problems[0]["message"])
		for method in ("`crm.api.${page.doctype}`", "'crm.api.' + page.doctype", "method"):
			[problem] = check(f"export default {{ onOpen(page) {{ page.call({method}) }} }}").problems
			self.assertEqual(
				(problem["code"], problem["path"], problem["level"]),
				("dynamic_method", "page.call", "warning"),
			)

	def test_a_template_literal_without_expressions_is_a_string(self):
		script = f"""export default {{
  header: {{ a: {{ label: 'A', run: `{HERE_MODULE}.update_record` }} }},
  onOpen(page) {{ page.call(`{HERE_MODULE}.read_form_dict`) }},
}}"""
		self.assertEqual(check(script).problems, [])
		[problem] = check("export default { onOpen(page) { page.call(`crm.api.missing.method`) } }").problems
		self.assertEqual(problem["code"], "unknown_method")

	def test_a_function_run_is_not_a_method_name(self):
		for run in ("(page) => page.call('frappe.ping')", "someFunction", "makeRun('x')"):
			script = f"export default {{ header: {{ a: {{ label: 'A', run: {run} }} }} }}"
			self.assertEqual(check(script).problems, [], run)


def call_script(method: str, arguments: str) -> str:
	return (
		f"export default {{ async onOpen(page) {{ await page.call('{HERE_MODULE}.{method}'{arguments}) }} }}"
	)


def run_script(method: str, input: str = "") -> str:
	return f"export default {{ header: {{ a: {{ label: 'A', {input}run: '{HERE_MODULE}.{method}' }} }} }}"


class TestMethodArguments(IntegrationTestCase):
	def test_arguments_the_method_takes_pass(self):
		for script in (
			call_script("update_record", ", { doctype: page.doctype, name: page.doc.name }"),
			call_script("update_record", ", { doctype: 'CRM Deal', 'name': page.doc.name, note }"),
			call_script("read_form_dict", ""),
			call_script("read_form_dict", ", { deal: page.doc.name }"),
			call_script("take_anything", ", { doctype: 'CRM Deal', deal: page.doc.name }"),
		):
			self.assertEqual(check(script).problems, [], script)

	def test_a_missing_argument_is_refused_with_the_signature(self):
		[problem] = check(call_script("update_record", ", { deal: page.doc.name }")).problems
		self.assertEqual(
			{key: problem[key] for key in ("level", "path", "code", "known", "line")},
			{
				"level": "error",
				"path": "page.call",
				"code": "method_arguments",
				"known": ["doctype", "name", "note"],
				"line": 1,
			},
		)
		self.assertEqual(
			problem["message"],
			f"'{HERE_MODULE}.update_record' takes (doctype: str, name: str, note: str | None = None). "
			"Missing: doctype, name. Not taken: deal.",
		)

	def test_a_name_the_method_does_not_take_is_refused(self):
		script = call_script("update_record", ", { doctype: 'CRM Deal', name: page.doc.name, notes: '' }")
		[problem] = check(script).problems
		self.assertTrue(problem["message"].endswith("= None). Not taken: notes."))

	def test_missing_is_not_guessed_when_the_arguments_are_not_all_readable(self):
		for arguments in (", args", ", { ...args }", ", { [key]: 1 }", ", makeArgs()"):
			self.assertEqual(check(call_script("close_record", arguments)).problems, [], arguments)
		[problem] = check(call_script("close_record", ", { ...args, deal: 1 }")).problems
		self.assertTrue(problem["message"].endswith("reason: str). Not taken: deal."))

	def test_kwargs_still_needs_its_required_parameters(self):
		[problem] = check(call_script("take_anything", ", { deal: 1 }")).problems
		self.assertIn("takes (doctype: str, **kwargs). Missing: doctype.", problem["message"])

	def test_a_run_path_gets_doctype_and_name_plus_the_input(self):
		reason = "input: [{ fieldname: 'reason', fieldtype: 'Data', reqd: 1 }], "
		self.assertEqual(check(run_script("update_record")).problems, [])
		self.assertEqual(check(run_script("close_record", reason)).problems, [])
		self.assertEqual(check(run_script("close_record", "input: makeFields(), ")).problems, [])
		[problem] = check(run_script("close_record")).problems
		self.assertEqual((problem["code"], problem["path"]), ("method_arguments", "header.a.run"))
		self.assertIn("Missing: reason. run as a method path sends {doctype, name} plus", problem["message"])
		[problem] = check(run_script("update_record", reason)).problems
		self.assertIn("Not taken: reason. run as a method path", problem["message"])
		self.assertIn("use a function with page.call for other arguments.", problem["message"])

	def test_a_method_that_is_not_whitelisted_shows_no_signature(self):
		script = "export default { onOpen(page) { page.call('crm.page_scripts.methods.format_signature', { deal: 1 }) } }"
		[problem] = check(script).problems
		self.assertEqual(problem["code"], "unknown_method")
		self.assertNotIn("takes", problem["message"])

	def test_the_last_override_is_checked(self):
		overrides = {"app.module.method": ["missing.path", f"{HERE_MODULE}.read_form_dict"]}
		get_hooks = frappe.get_hooks

		def get_test_hooks(hook=None, *args, **kwargs):
			return overrides if hook == "override_whitelisted_methods" else get_hooks(hook, *args, **kwargs)

		with patch("frappe.get_hooks", side_effect=get_test_hooks):
			problems = check(
				"export default { onOpen(page) { page.call('app.module.method', { a: 1 }) } }"
			).problems
		self.assertEqual(problems, [])


class TestSummary(IntegrationTestCase):
	def test_reference_example(self):
		script = """export default {
  header: { request_quote: { label: 'Create quotation', hidden: (page) => page.doc.status !== 'Won', run: 'frappe.client.get' } },
  tabs: { emails: { hidden: (page) => page.doc.status === 'Lost' } },
  fields: { lost_reason: { reqd: (page) => page.doc.status === 'Lost' }, probability: { onChange() {} } },
  beforeSave(page) {},
}"""
		self.assertEqual(
			check(script).summary,
			"Adds header action 'Create quotation' (calls frappe.client.get). Hides tab 'emails' by condition. "
			"Changes fields lost_reason, probability. Runs before save.",
		)


def list_check(script: str, view: str = "List") -> ScriptCheck:
	return check(script, view=view)


def problem_at(result: ScriptCheck, path: str) -> dict:
	[problem] = [p for p in result.problems if p["path"] == path]
	return problem


class TestListPage(IntegrationTestCase):
	def setUp(self):
		frappe.db.delete("CRM Form Script", {"dt": "CRM Deal"})

	def test_another_views_page_names_are_refused(self):
		script = """export default {
  rowActions: { a: { label: 'A', run: (page, row) => { page.doc.status = 'Lost'; page.save(); page.tabs.activate('notes') } } },
  bulkActions: { b: { label: 'B', run: ({ doc }, names) => doc } },
}"""
		result = list_check(script)
		self.assertEqual(
			codes(result),
			[
				("not_on_page", "page.doc"),
				("not_on_page", "page.save"),
				("not_on_page", "page.tabs.activate"),
			],
		)
		self.assertTrue(all(p["level"] == "error" for p in result.problems))
		self.assertEqual(problem_at(result, "page.save")["message"], "'page.save' is not on a List page")
		self.assertIn("selection", problem_at(result, "page.save")["known"])

	def test_unknown_fieldnames_are_refused(self):
		script = """export default {
  columns: { website: { format: (value) => value }, websit: { icon: 'lucide-globe' } },
  switches: { open: { label: 'Open', filters: { status: 'Open', stat: 'x' } } },
  fetch: ['probability', 'probabilty'],
}"""
		result = list_check(script)
		self.assertEqual(
			codes(result),
			[
				("unknown_field", "columns.websit"),
				("unknown_field", "switches.open.filters"),
				("unknown_field", "fetch"),
			],
		)
		self.assertTrue(all(p["level"] == "error" for p in result.problems))
		self.assertEqual(problem_at(result, "fetch")["message"], "CRM Deal has no field 'probabilty'")

	def test_kanban_names_are_checked(self):
		self.assertEqual(
			list_check(
				"export default { counts: ['notes'], cardActions: ['task', 'call'] }", "Kanban"
			).problems,
			[],
		)
		self.assertEqual(
			codes(list_check("export default { cardActions: ['email'], rowActions: {} }", "Kanban")),
			[("unknown_item", "cardActions"), ("unknown_key", "rowActions")],
		)

	def test_a_site_script_patches_the_create_action_and_does_not_replace_it(self):
		hooks = "export default { create: { defaults: () => ({ territory: 'India' }), beforeRun() {}, afterRun() {} } }"
		result = check(hooks, "CRM Organization", "List")
		self.assertEqual(result.problems, [])
		self.assertEqual(result.summary, "Changes New: defaults, beforeRun, afterRun.")
		replace = "export default { create: { run: 'frappe.client.insert', form: { doctype: 'CRM Organization' } } }"
		result = check(replace, "CRM Organization", "List")
		self.assertEqual(
			[(p["code"], p["path"], p["level"]) for p in result.problems],
			[("not_patchable", "create.run", "error"), ("not_patchable", "create.form", "error")],
		)
		function = (
			"export default { create: async (page, values) => page.create('CRM Organization', values) }"
		)
		self.assertEqual(check(function, "CRM Organization", "List").problems, [])

	def test_a_component_is_refused_in_a_site_script(self):
		script = """export default {
  columns: { website: { component: WebsiteCell } },
  create: { component: DealModal },
  emptyState: { title: 'No deals', icon: { render: () => null } },
}"""
		result = list_check(script)
		self.assertEqual(
			codes(result),
			[
				("app_only", "columns.website.component"),
				("app_only", "create"),
				("app_only", "emptyState.icon"),
			],
		)
		self.assertIn(
			"render: (h, { row, value })", problem_at(result, "columns.website.component")["message"]
		)
		fixed = """export default {
  columns: { website: { render: (h, { value }) => h('a', { href: value }, value) } },
  create: async (page, values) => page.create('CRM Deal', values),
  emptyState: { title: 'No deals', icon: 'lucide-handshake' },
}"""
		self.assertEqual(list_check(fixed).problems, [])

	def test_what_only_crm_files_set_is_refused_in_a_record_script(self):
		script = """export default {
  header: { enrich: { component: EnrichAction, commands: (ctx) => [] }, convert: { label: 'Convert', primary: true, tooltip: 'Why', run() {} } },
  quickActions: { follow: { label: 'Follow', shortLabel: 'F', run() {} } },
  tabs: { events: { label: 'Events', icon: { render: () => null }, component: EventsTab, action: { label: 'Add', run() {} } } },
  panelSections: { next: { label: 'Next', render: (h) => h('div'), count: 2 } },
  fields: { organization: { create: (page) => (value) => value } },
  timelineRows: { visit: VisitRow },
  body: { component: CallSummary },
}"""
		result = check(script)
		self.assertEqual(
			codes(result),
			[
				("app_only", "header.enrich.component"),
				("app_only", "header.enrich.commands"),
				("app_only", "header.convert.primary"),
				("app_only", "header.convert.tooltip"),
				("app_only", "quickActions.follow.shortLabel"),
				("app_only", "tabs.events.icon"),
				("app_only", "tabs.events.component"),
				("app_only", "tabs.events.action"),
				("app_only", "panelSections.next.count"),
				("app_only", "fields.organization.create"),
				("app_only", "timelineRows"),
				("app_only", "body"),
			],
		)
		self.assertIn("render: (h, { doc })", problem_at(result, "tabs.events.component")["message"])
		self.assertIn("label and run", problem_at(result, "header.enrich.component")["message"])
		fixed = """export default {
  header: { convert: { label: 'Convert', description: 'Why', run() {} } },
  tabs: { events: { label: 'Events', icon: 'lucide-calendar', render: (h, { doc }) => h('div', doc.name) } },
  activityTabs: ['calls'],
}"""
		self.assertEqual(check(fixed).problems, [])

	def test_a_site_script_patches_crm_s_header_action_and_does_not_replace_it(self):
		hooks = """export default {
  header: { create_quotation: { label: 'Quote', defaults: () => ({}), beforeRun() {}, afterRun() {} } },
}"""
		self.assertEqual(check(hooks).problems, [])
		replace = """export default {
  header: { create_quotation: { run: 'frappe.client.insert', args: (page) => ({}), form: { doctype: 'CRM Deal' } } },
}"""
		result = check(replace)
		self.assertEqual(
			[(p["code"], p["path"], p["level"]) for p in result.problems],
			[
				("not_patchable", "header.create_quotation.run", "error"),
				("not_patchable", "header.create_quotation.args", "error"),
				("not_patchable", "header.create_quotation.form", "error"),
			],
		)
		self.assertIn(
			"defaults, beforeRun, afterRun", problem_at(result, "header.create_quotation.run")["message"]
		)

	def test_a_site_script_patches_crm_lead_s_convert_and_does_not_replace_it(self):
		hooks = """export default {
  header: { convert: {
    label: 'Make deal',
    dialogSize: '2xl',
    defaults: (page) => ({ deal_owner: page.doc.lead_owner }),
    beforeRun(page, values) { if (!values.status) throw page.fields.setError('status', 'Pick one') },
    afterRun(page, deal) { page.toast.success('Made ' + deal) },
  } },
}"""
		self.assertEqual(check(hooks, "CRM Lead").problems, [])
		replace = """export default {
  header: { convert: { run: 'frappe.client.insert', args: (page) => ({}), form: { doctype: 'CRM Deal' } } },
}"""
		self.assertEqual(
			[(p["code"], p["path"], p["level"]) for p in check(replace, "CRM Lead").problems],
			[
				("not_patchable", "header.convert.run", "error"),
				("not_patchable", "header.convert.args", "error"),
				("not_patchable", "header.convert.form", "error"),
			],
		)

	def test_a_site_script_hides_crm_lead_s_convert_and_adds_its_own(self):
		script = """export default {
  header: {
    convert: { hidden: true },
    make_deal: {
      label: 'Make deal',
      dialogSize: '3xl',
      form: { doctype: 'CRM Deal', layout: 'Quick Entry', existing: { organization: 'organization_details_section' } },
      args: (page, values) => ({ doc: { ...values, lead: page.doc.name } }),
      run: 'crm.api.deal.create_deal',
      afterRun: (page, deal) => page.open('CRM Deal', deal),
    },
  },
}"""
		self.assertEqual(check(script, "CRM Lead").problems, [])

	def test_a_dialog_size_is_one_of_frappe_ui_s(self):
		create = "export default { create: { dialogSize: '5xl', defaults: () => ({}) } }"
		self.assertEqual(check(create, "CRM Deal", "List").problems, [])
		self.assertEqual(
			codes(check("export default { create: { dialogSize: 'full' } }", "CRM Deal", "List")),
			[("unknown_option", "create.dialogSize")],
		)

	def test_an_action_names_its_own_key(self):
		script = """export default {
  header: { quote: { label: 'Quote', run: 'frappe.client.get_count', shortcut: 'Shift+Q' } },
  quickActions: { ping: { label: 'Ping', run: (page) => {}, shortcut: 'Shift+P' } },
}"""
		self.assertEqual(check(script, "CRM Deal").problems, [])
		listed = (
			"export default { header: { quote: { label: 'Quote', run: (page) => {}, shortcut: 'Shift+Q' } } }"
		)
		self.assertEqual(check(listed, "CRM Deal", "List").problems, [])

	def test_a_key_crm_keeps_is_refused(self):
		script = """export default {
  header: {
    one: { label: 'One', run: (page) => {}, shortcut: 'P' },
    two: { label: 'Two', run: (page) => {}, shortcut: 'Shift+X' },
    three: { label: 'Three', run: (page) => {}, shortcut: 'Mod+K' },
  },
}"""
		result = check(script, "CRM Deal")
		self.assertEqual(
			codes(result),
			[
				("bad_shortcut", "header.one.shortcut"),
				("bad_shortcut", "header.two.shortcut"),
				("bad_shortcut", "header.three.shortcut"),
			],
		)
		self.assertTrue(result.has_errors)
		self.assertIn("bare letter", result.problems[0]["message"])
		self.assertIn("a key CRM already uses", result.problems[1]["message"])

	def test_two_actions_with_one_key_are_refused(self):
		script = """export default {
  header: { quote: { label: 'Quote', run: (page) => {}, shortcut: 'Shift+Q' } },
  quickActions: { other: { label: 'Other', run: (page) => {}, shortcut: 'Shift+Q' } },
}"""
		self.assertEqual(codes(check(script, "CRM Deal")), [("same_shortcut", "quickActions.other.shortcut")])

	def test_a_site_script_adds_an_action_with_a_form(self):
		script = """export default {
  header: { make_quote: {
    label: 'Make quote',
    form: { doctype: 'CRM Deal', layout: 'Quick Entry', title: 'Quote', submitLabel: 'Make', existing: { organization: 'Organization' } },
    defaults: (page, values) => ({ status: 'Qualification' }),
    beforeRun(page, values) { if (!values.deal_owner) throw page.fields.setError('deal_owner', 'Pick one') },
    args: (page, values) => ({ doc: { doctype: 'CRM Deal', ...values } }),
    run: 'frappe.client.insert',
    afterRun(page, result) { page.open(result.name) },
  } },
}"""
		# setError names a field of the form (CRM Deal), not of the page (CRM Organization)
		self.assertEqual(check(script, "CRM Organization").problems, [])
		on_page = "export default { beforeSave(page) { throw page.fields.setError('deal_owner', 'x') } }"
		self.assertEqual(
			codes(check(on_page, "CRM Organization")), [("unknown_field", "page.doc.deal_owner")]
		)

	def test_a_site_script_hooks_the_call_logs_create_lead(self):
		script = """export default {
  header: {
    add_task: { hidden: true },
    call_back: { label: 'Ring back' },
    create_lead: {
      defaults: (page) => ({ source: 'Phone Call' }),
      beforeRun(page, values) { if (!values.first_name) throw page.fields.setError('first_name', 'Pick one') },
      afterRun(page, lead) { page.open('CRM Lead', lead) },
    },
  },
  order: { header: ['add_follow_up'] },
}"""
		# the patch has CRM's form (CRM Lead): its setError is not checked against CRM Call Log
		self.assertEqual(check(script, "CRM Call Log").problems, [])
		refused = "export default { header: { create_lead: { run: 'x.y', form: { doctype: 'CRM Deal' } } } }"
		refusals = [code for code in codes(check(refused, "CRM Call Log")) if code[0] == "not_patchable"]
		self.assertEqual(
			sorted(refusals),
			[("not_patchable", "header.create_lead.form"), ("not_patchable", "header.create_lead.run")],
		)

	def test_a_list_script_hooks_the_call_logs_row_create_lead(self):
		script = """export default {
  rowActions: {
    call_again: { hidden: true },
    create_lead: {
      defaults: (page, row) => ({ source: 'Phone Call' }),
      beforeRun(page, row, values) { if (!values.first_name) throw new Error('Pick one') },
      afterRun(page, row, lead) {},
    },
  },
}"""
		# CRM's list.js row actions are known names, patched as CRM's header actions are
		self.assertEqual(check(script, "CRM Call Log", "List").problems, [])
		refused = "export default { rowActions: { create_lead: { run: 'x.y', args: () => ({}), form: { doctype: 'CRM Deal' } }, copy: { label: 'Copy', run() {} } } }"
		self.assertEqual(
			sorted(
				code for code in codes(check(refused, "CRM Call Log", "List")) if code[0] == "not_patchable"
			),
			[
				("not_patchable", "rowActions.create_lead.args"),
				("not_patchable", "rowActions.create_lead.form"),
				("not_patchable", "rowActions.create_lead.run"),
			],
		)
		self.assertTrue(check(refused, "CRM Call Log", "List").has_errors)

	def test_tabs_and_panel_sections_of_a_dialog_record_get_a_full_page_note(self):
		script = """export default {
  tabs: { details: { hidden: true } },
  panelSections: { connections: { hidden: true } },
  header: { open: { label: 'Open', run() {} } },
}"""
		result = check(script, "CRM Task")
		self.assertEqual(
			[(p["level"], p["code"], p["path"]) for p in result.problems],
			[("info", "full_page_only", "panelSections"), ("info", "full_page_only", "tabs")],
		)
		self.assertFalse(result.has_errors)
		self.assertIn("show only on its full page", result.problems[0]["message"])
		self.assertEqual(codes(check(script)), [])

	def test_views_mode_gives_a_doctypes_views_json(self):
		self.assertEqual(
			run_checker({"mode": "views", "doctype": "CRM Task"}), {"record": "dialog", "problems": []}
		)
		self.assertEqual(
			run_checker({"mode": "views", "doctype": "CRM Lead"})["tabs"],
			{
				"events": {"when": "saved record"},
				"whatsapp": {"when": "saved record, WhatsApp enabled for CRM"},
			},
		)
		self.assertEqual(run_checker({"mode": "views", "doctype": "CRM Lost Reason"}), {"problems": []})
		self.assertEqual(
			run_checker({"mode": "views", "doctype": "FCRM Note"}),
			{"record": "dialog", "views": ["list", "cards"], "default_view": "cards", "problems": []},
		)

	def test_every_views_json_is_valid(self):
		folder = os.path.join(REPOSITORY, "crm", "crm_pages", "doctypes")
		for name in sorted(os.listdir(folder)):
			if not os.path.exists(os.path.join(folder, name, "views.json")):
				continue
			doctype = frappe.unscrub(name).replace("Crm ", "CRM ").replace("Fcrm ", "FCRM ")
			self.assertEqual(run_checker({"mode": "views", "doctype": doctype})["problems"], [], name)
			# and merged with the installed apps' layers, with the page files they name
			views = PageApps().get_views(doctype)
			pages = PageApps().get_page_files(doctype)
			request = {"mode": "views", "doctype": doctype, "views": views, "pages": pages}
			self.assertEqual(run_checker(request)["problems"], [], name)

	def test_run_paths_send_what_their_key_sends(self):
		ok = """export default {
  header: { h: { label: 'H', run: 'crm.page_scripts.test_checker.take_anything' } },
  rowActions: { r: { label: 'R', run: 'crm.page_scripts.test_checker.update_record' } },
  bulkActions: { b: { label: 'B', run: 'crm.page_scripts.test_checker.update_records' } },
}"""
		self.assertEqual(list_check(ok).problems, [])
		wrong = """export default {
  header: { h: { label: 'H', run: 'crm.page_scripts.test_checker.update_record' } },
  bulkActions: { b: { label: 'B', run: 'crm.page_scripts.test_checker.update_record' } },
}"""
		result = list_check(wrong)
		self.assertEqual(
			codes(result), [("method_arguments", "header.h.run"), ("method_arguments", "bulkActions.b.run")]
		)
		self.assertIn("Missing: name.", problem_at(result, "header.h.run")["message"])
		self.assertIn("sends {doctype, names}", problem_at(result, "bulkActions.b.run")["message"])

	def test_summary(self):
		script = """export default {
  rowActions: { copy: { label: 'Copy link', run: (page, row) => page.openUrl(row.name) } },
  bulkActions: { close: { label: 'Close', run: 'crm.page_scripts.test_checker.update_records' } },
  switches: { open: { label: 'Open only', filters: { status: 'Open' } } },
  columns: { website: { format: (value) => value } },
  emptyState: { title: 'No deals' },
  create: (page, values) => page.create('CRM Deal', values),
  fetch: ['probability'],
}"""
		self.assertEqual(
			list_check(script).summary,
			"Adds row action 'Copy link'. Adds bulk action 'Close' (calls crm.page_scripts.test_checker.update_records). "
			"Adds switch 'Open only'. Changes columns website. Replaces New. Sets the empty list's text. "
			"Loads fields probability.",
		)
		self.assertEqual(
			list_check("export default { counts: ['notes'], cardActions: ['task'] }", "Kanban").summary,
			"Shows counts notes. Card + adds task.",
		)


def cards_check(script: str) -> ScriptCheck:
	return check(script, doctype="FCRM Note", view="Cards")


class TestCardsScript(IntegrationTestCase):
	"""cards.js: fieldnames of the doctype, a text body, 1 to 6 body lines, at most 2 footer fields."""

	def test_the_note_cards_js_is_clean(self):
		source = read(REPOSITORY, "crm", "crm_pages", "doctypes", "fcrm_note", "cards.js")
		result = cards_check(source)
		self.assertEqual(result.problems, [])
		self.assertEqual(
			result.summary,
			"Card shows title title; subtitle reference_docname; body content (3 lines); footer owner, modified.",
		)

	def test_unknown_fields_are_refused(self):
		result = cards_check(
			"export default { title: 'titel', subtitle: 'refrence', footer: ['owner', 'x'] }"
		)
		self.assertEqual(
			codes(result),
			[("unknown_field", "title"), ("unknown_field", "subtitle"), ("unknown_field", "footer")],
		)
		self.assertTrue(result.has_errors)

	def test_body_lines_and_footer_are_checked(self):
		result = cards_check(
			"export default { body: 'title', bodyLines: 7, footer: ['owner', 'modified', 'creation'] }"
		)
		self.assertEqual(
			codes(result), [("wrong_type", "body"), ("wrong_type", "bodyLines"), ("wrong_shape", "footer")]
		)
		self.assertIn("title is Data", problem_at(result, "body")["message"])
		self.assertEqual(
			codes(cards_check("export default { bodyLines: 1.5 }")), [("wrong_type", "bodyLines")]
		)
		self.assertEqual(
			codes(cards_check("export default { bodyLines: '3' }")), [("wrong_type", "bodyLines")]
		)

	def test_a_column_reads_the_card_fields(self):
		script = """export default {
  subtitle: 'reference_docname',
  columns: { reference_docname: { format: (value, row) => row.reference_docname + row.pinned } },
}"""
		self.assertEqual(codes(cards_check(script)), [("not_fetched", "row.pinned")])

	def test_another_views_keys_are_refused(self):
		self.assertEqual(
			codes(cards_check("export default { rowActions: {}, counts: [] }")),
			[("unknown_key", "rowActions"), ("unknown_key", "counts")],
		)


class TestRowReads(IntegrationTestCase):
	"""A row has the list's default fields, `fetch` and a column's own field; any other row.<field> read is refused."""

	def setUp(self):
		frappe.db.delete("CRM Form Script", {"dt": "CRM Deal"})

	def test_a_field_the_rows_do_not_load_names_fetch(self):
		script = """export default {
  rowActions: { visit: { label: 'Visit', hidden: (page, row) => !row.website, run: (page, row) => page.openUrl(row.website) } },
}"""
		result = list_check(script)
		self.assertEqual(codes(result), [("not_fetched", "row.website")])
		problem = result.problems[0]
		self.assertEqual(problem["level"], "error")
		self.assertIn("Add 'website' to fetch: fetch: ['website']", problem["message"])
		self.assertEqual(
			list_check(
				script.replace("export default {", "export default {\n  fetch: ['website'],")
			).problems,
			[],
		)

	def test_default_fields_fetch_and_a_columns_own_field_are_loaded(self):
		script = """export default {
  fetch: ['status', 'organization', 'email', '_assign', 'currency'],
  rowActions: { a: { label: 'A', hidden: (page, { status, organization }) => status === 'Lost' || !organization, run: (page, row) => page.open('CRM Deal', row.name) } },
  columns: {
    website: { format: (value, row) => row.website || row.email, badge: (value, row) => row._assign ? 'blue' : 'gray' },
    annual_revenue: { render: (h, { row, value }) => h('span', row.currency + value + row.organization_logo) },
  },
}"""
		self.assertEqual(list_check(script).problems, [])

	def test_the_site_default_columns_are_not_loaded_fields(self):
		# an admin can change the site-default row, so its columns may not be on the row
		script = "export default { rowTitle: (row) => row.status + row.sla_status }"
		self.assertEqual(
			codes(list_check(script)), [("not_fetched", "row.status"), ("not_fetched", "row.sla_status")]
		)

	def test_a_column_map_names_options_of_its_select_field(self):
		script = """export default {
  columns: {
    priority: { icon: { Low: 'crm-priority-low', Urgent: 'lucide-flame' }, tooltip: (value) => value },
    status: { badge: { Done: 'green' }, tooltip: { Todo: 'Not started' } },
  },
}"""
		for view in ("List", "Kanban"):
			result = check(script, "CRM Task", view)
			self.assertEqual(codes(result), [("unknown_option", "columns.priority.icon.Urgent")], view)
			problem = problem_at(result, "columns.priority.icon.Urgent")
			self.assertEqual(problem["level"], "warning")
			self.assertIn('"Urgent" is not an option of priority: Low, Medium, High', problem["message"])
			self.assertFalse(result.has_errors)

	def test_a_phone_column_hides_its_call_button_row_by_row(self):
		script = """export default {
  fetch: ['type'],
  columns: {
    to: { format: (value) => value, fieldActions: (value, row) => row.type === 'Outgoing' },
    from: { fieldActions: false },
    status: { badge: { Completed: 'green', 'No Answer': 'red' } },
    type: { icon: { Incoming: 'lucide-phone-incoming', Outgoing: 'lucide-phone-outgoing' } },
  },
}"""
		result = check(script, "CRM Call Log", "List")
		self.assertEqual(codes(result), [])

	def test_a_list_turns_off_bulk_edit_and_import_and_reloads(self):
		script = """export default {
  fetch: ['status'],
  bulkEdit: false,
  import: false,
  pageFilterLabel: (filters) => filters.status,
  autoReload: { seconds: 5, when: (row) => row.status === 'Completed' },
}"""
		self.assertEqual(codes(check(script, "CRM Call Log", "List")), [])
		# when(row) reads only the row's loaded fields; a switch is a boolean
		unread = check(
			"export default { autoReload: { seconds: 5, when: (row) => row.end_time } }",
			"CRM Call Log",
			"List",
		)
		self.assertEqual(codes(unread), [("not_fetched", "row.end_time")])
		wrong = check(
			"export default { bulkEdit: () => false, autoReload: { every: 5 } }", "CRM Call Log", "List"
		)
		self.assertEqual(codes(wrong), [("wrong_type", "bulkEdit"), ("unknown_property", "autoReload.every")])

	def test_a_list_titles_its_rows(self):
		script = """export default {
  fetch: ['from'],
  rowTitle: (row) => row.from,
}"""
		self.assertEqual(codes(check(script, "CRM Call Log", "List")), [])
		# its row reads are checked like a column's, and it must be a function
		unread = check("export default { rowTitle: (row) => row.end_time }", "CRM Call Log", "List")
		self.assertEqual(codes(unread), [("not_fetched", "row.end_time")])
		not_function = check("export default { rowTitle: 'id' }", "CRM Call Log", "List")
		self.assertEqual(codes(not_function), [("wrong_type", "rowTitle")])

	def test_every_row_parameter_is_checked(self):
		script = """export default {
  columns: {
    status: { format: (value, row) => { const { probability } = row; const r = row; return r.next_step + probability } },
    annual_revenue: { render: (h, props) => h('span', props.row.lost_reason) },
    email: { icon: (value, { website }) => website && 'lucide-globe' },
  },
  rowActions: { a: { label: 'A', run: (page, row) => row.nope } },
}"""
		self.assertEqual(
			codes(list_check(script)),
			[
				("not_fetched", "row.probability"),
				("not_fetched", "row.next_step"),
				("not_fetched", "row.lost_reason"),
				("not_fetched", "row.website"),
				("unknown_field", "row.nope"),
			],
		)

	def test_a_value_parameter_is_not_page(self):
		script = "export default { columns: { status: { format: (value) => value.toUpperCase() } } }"
		self.assertEqual(list_check(script).problems, [])
		self.assertEqual(
			codes(list_check("export default { columns: { status: { format: async (value) => value } } }")),
			[("promise_in_value", "columns.status.format")],
		)

	def test_a_fetch_that_is_not_a_literal_list_is_not_guessed(self):
		script = (
			"export default { fetch: FIELDS, columns: { status: { format: (value, row) => row.website } } }"
		)
		self.assertEqual(list_check(script).problems, [])

	def test_the_other_list_scripts_fetch_is_loaded(self):
		other = "export default { fetch: ['website'] }"
		frappe.get_doc(
			{
				"doctype": "CRM Form Script",
				"name": "Deal list fetch",
				"dt": "CRM Deal",
				"view": "List",
				"script": other,
				"enabled": 1,
			}
		).insert()
		card = "export default { columns: { status: { format: (value, row) => row.website + row.lost_reason } } }"
		result = list_check(card, "Kanban")
		self.assertEqual(codes(result), [("not_fetched", "row.lost_reason")])
		self.assertIn("CRM Deal List page script", result.problems[0]["message"])
		# on a List page the site's own row is the one being replaced
		self.assertEqual(
			codes(list_check(card.replace("lost_reason", "website"))), [("not_fetched", "row.website")]
		)

	def test_a_form_has_no_row_check(self):
		script = "export default { fields: { products: { onRowAdd: (page, row) => row.anything } } }"
		self.assertEqual(check(script).problems, [])


class TestCheckerUnavailable(IntegrationTestCase):
	"""Without a working `node`, a page script check is refused with checker_unavailable."""

	def assert_unavailable(self, message: str, **run):
		with patch("crm.page_scripts.checker.subprocess.run", **run):
			[problem] = check("export default {}").problems
		self.assertEqual((problem["code"], problem["level"]), ("checker_unavailable", "error"))
		self.assertEqual(problem["message"], message)

	def test_missing_node(self):
		with patch("crm.page_scripts.checker.shutil.which", return_value=None):
			self.assert_unavailable(
				"Node.js is not installed on this server, so page scripts cannot be checked",
				side_effect=AssertionError("no process may start"),
			)

	def test_a_failed_spawn_a_crash_and_a_timeout(self):
		failed = "The page script checker failed. The Error Log has the details."
		self.assert_unavailable(failed, side_effect=PermissionError("node"))
		crash = subprocess.CompletedProcess([], 1, stdout="", stderr="Error: boom")
		self.assert_unavailable(failed, return_value=crash)
		not_json = subprocess.CompletedProcess([], 0, stdout="not json", stderr="")
		self.assert_unavailable(failed, return_value=not_json)
		timeout = subprocess.TimeoutExpired("node", CHECKER_TIMEOUT)
		self.assert_unavailable(
			f"The page script checker did not finish in {CHECKER_TIMEOUT} seconds", side_effect=timeout
		)

	def test_the_checker_gets_the_script_on_stdin_without_a_shell(self):
		with patch("crm.page_scripts.checker.subprocess.run", wraps=subprocess.run) as run:
			check("export default {}")
		[(command,), options] = run.call_args
		self.assertEqual(command[1:], ["--disallow-code-generation-from-strings", CHECKER_PATH])
		self.assertIn('"source": "export default {}"', options["input"])
		self.assertEqual(options["timeout"], CHECKER_TIMEOUT)
		self.assertNotIn("shell", options)


class TestBundle(IntegrationTestCase):
	"""checker/checker.mjs is one module built from the sources its manifest names."""

	def setUp(self):
		self.manifest = json.loads(read(HERE, "checker", "manifest.json"))

	def test_the_bundle_runs_alone(self):
		bundle = read(CHECKER_PATH)
		self.assertFalse(re.search(r"^(import|export .* from)\b|\brequire\(", bundle, re.MULTILINE))
		self.assertTrue(os.path.exists(os.path.join(HERE, "checker", "acorn.LICENSE")))
		request = json.dumps({"mode": "outline", "sources": ["class CRMDeal { onLoad() {} }"]})
		with tempfile.TemporaryDirectory() as folder:
			alone = shutil.copy(CHECKER_PATH, folder)
			process = subprocess.run(
				[shutil.which("node"), "--disallow-code-generation-from-strings", alone],
				input=request,
				capture_output=True,
				text=True,
				timeout=CHECKER_TIMEOUT,
				cwd=folder,
			)
		self.assertEqual(process.stderr, "")
		self.assertEqual(
			json.loads(process.stdout),
			[{"classes": [{"name": "CRMDeal", "methods": ["onLoad"]}], "functions": []}],
		)

	def test_the_bundle_was_built_from_the_current_sources(self):
		if not os.path.isdir(os.path.join(REPOSITORY, "frontend", "src")):
			self.skipTest("the app was installed without its frontend sources")
		self.assertEqual(sha256(CHECKER_PATH), self.manifest["bundle"], REBUILD)
		for path, digest in self.manifest["sources"].items():
			self.assertEqual(sha256(os.path.join(REPOSITORY, path)), digest, f"{path}: {REBUILD}")
		checker_sources = os.path.join("frontend", "src", "pageScripts", "checker")
		for name in os.listdir(os.path.join(REPOSITORY, checker_sources)):
			self.assertIn(f"{checker_sources}/{name}", self.manifest["sources"], REBUILD)
		# the bundle carries every doctype's views.json
		doctypes = os.path.join("crm", "crm_pages", "doctypes")
		for name in os.listdir(os.path.join(REPOSITORY, doctypes)):
			if os.path.exists(os.path.join(REPOSITORY, doctypes, name, "views.json")):
				self.assertIn(f"{doctypes}/{name}/views.json", self.manifest["sources"], REBUILD)

	def test_acorn_is_the_pinned_version(self):
		if not os.path.isdir(os.path.join(REPOSITORY, "frontend", "src")):
			self.skipTest("the app was installed without its frontend sources")
		package = json.loads(read(REPOSITORY, "frontend", "package.json"))
		self.assertEqual(package["devDependencies"]["acorn"], self.manifest["packages"]["acorn"], REBUILD)


def sha256(path: str) -> str:
	with open(path, "rb") as file:
		return hashlib.sha256(file.read()).hexdigest()
