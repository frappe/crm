import tempfile
import textwrap
from pathlib import Path
from unittest import TestCase

from crm.api.checks import agent_api

GOOD = '''
@frappe.whitelist(methods=["GET"])
def get_deal(name: str) -> dict:
	"""Return one deal.

	name: the deal's name
	"""
	return frappe.get_doc("CRM Deal", name).as_dict()
'''


def get_rules(source: str, file: str = "crm/api/deal/__init__.py") -> list[str]:
	return [v.rule for v in agent_api.get_file_violations(textwrap.dedent(source), file)]


def method(decorators: str, signature: str = "name: str) -> dict", body: str = "pass") -> str:
	return f'''
{decorators}
def fn({signature}:
	"""Do one thing.

	name: a name
	"""
	{body}
'''


class TestAgentApiRules(TestCase):
	def test_a_good_method_passes(self):
		self.assertEqual(get_rules(GOOD), [])

	def test_http_methods(self):
		read_with_post = '@frappe.whitelist(methods=["GET", "POST"])\n@frappe.read_only()'
		self.assertEqual(get_rules(method('@frappe.whitelist(methods=["POST"])')), [])
		self.assertEqual(get_rules(method(read_with_post)), [])
		for decorator in (
			"@frappe.whitelist()",
			"@frappe.whitelist",
			'@frappe.whitelist(methods=["GET", "POST"])',
			'@frappe.whitelist(methods=["PUT"])',
			'@frappe.whitelist(methods=["get"])',
			"@frappe.whitelist(methods=[])",
			"@frappe.whitelist(methods=METHODS)",
		):
			self.assertEqual(get_rules(method(decorator)), ["http-methods"], decorator)

	def test_get_writes(self):
		get, post = '@frappe.whitelist(methods=["GET"])', '@frappe.whitelist(methods=["POST"])'
		save = "frappe.get_doc('CRM Deal', name).save()"
		self.assertEqual(get_rules(method(get, body=save)), ["get-writes"])
		self.assertEqual(
			get_rules(method(get, body="frappe.db.set_value('CRM Deal', name, 'x', 1)")), ["get-writes"]
		)
		self.assertEqual(get_rules(method(post, body=save)), [])
		self.assertEqual(get_rules(method(get, body="frappe.cache.set_value(name, 1)")), [])

	def test_typed_args(self):
		decorator = '@frappe.whitelist(methods=["POST"])'
		self.assertEqual(get_rules(method(decorator, "name: list[str] | None = None) -> dict")), [])
		self.assertEqual(get_rules(method(decorator, "name: 'list[') -> dict")), [])
		for signature in (
			"name) -> dict",
			"name: str | dict) -> dict",
			"name: Optional[Union[str, list]]) -> dict",
			"name: 'str | list[str]') -> dict",
			"name: str, **kwargs) -> dict",
		):
			self.assertIn("typed-args", get_rules(method(decorator, signature)), signature)

	def test_return_type(self):
		self.assertEqual(
			get_rules(method('@frappe.whitelist(methods=["POST"])', "name: str)")), ["return-type"]
		)

	def test_docstring(self):
		long_first_line = GOOD.replace("Return one deal.", "Return one deal" + "." * 80)
		no_argument_line = GOOD.replace("name: the deal's name", "")
		for source in (
			long_first_line,
			no_argument_line,
			'@frappe.whitelist(methods=["GET"])\ndef f() -> None:\n\tpass',
		):
			self.assertEqual(get_rules(source), ["docstring"])

	def test_location(self):
		self.assertEqual(get_rules(GOOD, "crm/api/deal/ui.py"), ["ui-only"])
		self.assertEqual(get_rules(GOOD, "crm/api/deal.py"), ["location"])
		self.assertEqual(get_rules(GOOD, "crm/fcrm/doctype/crm_deal/crm_deal.py"), ["location"])
		outside = GOOD.replace("get_deal", "get_slots").replace(
			'methods=["GET"]', 'allow_guest=True, methods=["GET"]'
		)
		self.assertEqual(get_rules(outside, "crm/api/booking.py"), [])

	def test_ui_only_on_every_ui_py_method_and_no_other(self):
		ui_only = GOOD.replace('methods=["GET"])\n', 'methods=["GET"])\n@ui_only\n')
		read_only_first = GOOD.replace(
			'methods=["GET"])\n', 'methods=["GET"])\n@frappe.read_only()\n@ui_only\n'
		)
		self.assertEqual(get_rules(ui_only, "crm/api/deal/ui.py"), [])
		self.assertEqual(get_rules(read_only_first, "crm/api/deal/ui.py"), [])
		self.assertEqual(get_rules(GOOD, "crm/api/deal/ui.py"), ["ui-only"])
		self.assertEqual(get_rules(ui_only, "crm/api/deal/__init__.py"), ["ui-only"])
		self.assertEqual(get_rules(ui_only, "crm/api/deal/guide.py"), ["ui-only"])

	def test_methods_defined_under_if_or_try_are_checked(self):
		source = "try:\n\timport x\nexcept ImportError:\n\t@frappe.whitelist()\n\tdef f():\n\t\tpass\n"
		self.assertIn("http-methods", get_rules(source))

	def test_doctype_class_methods_are_skipped(self):
		source = "class CRMDeal(Document):\n\t@frappe.whitelist()\n\tdef assign(self, users):\n\t\tpass\n"
		self.assertEqual(get_rules(source, "crm/fcrm/doctype/crm_deal/crm_deal.py"), [])

	def test_location_hint_by_method_then_by_module(self):
		self.assertEqual(agent_api.get_move_hint("crm.api.user.change_password"), "move it to crm/api/me/")
		self.assertEqual(agent_api.get_move_hint("crm.api.user.update_user_role"), "move it to crm/api/team/")

	def test_moved_to_wrappers_are_checked_for_http_methods_only(self):
		wrapper = "@frappe.whitelist(methods=['GET', 'POST'])\n@moved_to(get_deal)\ndef old(name):\n\treturn get_deal(name)\n"
		self.assertEqual(get_rules(wrapper, "crm/api/doc.py"), [])
		self.assertEqual(
			get_rules(wrapper.replace("methods=['GET', 'POST']", ""), "crm/api/doc.py"), ["http-methods"]
		)
		self.assertEqual(
			get_rules(wrapper.replace("methods=['GET', 'POST']", "methods=[]"), "crm/api/doc.py"),
			["http-methods"],
		)

	def test_error_names_the_rule_path_line_and_fix(self):
		(violation,) = agent_api.get_file_violations(textwrap.dedent(GOOD), "crm/api/deal.py")
		self.assertTrue(str(violation).startswith("crm/api/deal.py:3: [location] crm.api.deal.get_deal: "))
		self.assertIn("move it to crm/api/deal/", str(violation))
		self.assertIn("See crm/api/CONVENTIONS.md.", str(violation))


class TestAgentApiBaseline(TestCase):
	def make_app(self, files: dict[str, str]) -> Path:
		directory = tempfile.TemporaryDirectory()
		self.addCleanup(directory.cleanup)
		root = Path(directory.name)
		for file, source in {"crm/api/__init__.py": "", agent_api.BASELINE: "", **files}.items():
			(root / file).parent.mkdir(parents=True, exist_ok=True)
			(root / file).write_text(source)
		return root

	def test_module_name_shadows_a_builtin(self):
		root = self.make_app(
			{"crm/api/list.py": "", "crm/api/filter/__init__.py": "", "crm/api/deal/ui.py": ""}
		)
		self.assertEqual(
			[v.key for v in agent_api.get_violations(root)],
			["crm.api.filter: module-name", "crm.api.list: module-name"],
		)

	def test_new_violation_fails_and_a_baseline_line_lets_it_pass(self):
		root = self.make_app({"crm/api/deal.py": GOOD})
		(problem,) = agent_api.get_problems(root)
		self.assertIn("[location] crm.api.deal.get_deal", problem)
		(root / agent_api.BASELINE).write_text("# never add lines\ncrm.api.deal.get_deal: location\n")
		self.assertEqual(agent_api.get_problems(root), [])

	def test_a_stale_baseline_line_fails(self):
		root = self.make_app(
			{"crm/api/deal/__init__.py": GOOD, agent_api.BASELINE: "crm.api.deal.get_deal: location\n"}
		)
		(problem,) = agent_api.get_problems(root)
		self.assertIn("`crm.api.deal.get_deal: location` no longer applies. Delete the line.", problem)

	def test_new_methods_outside_crm_api_fail_and_name_a_package(self):
		root = self.make_app(
			{
				"crm/fcrm/doctype/crm_deal/crm_deal.py": GOOD,
				"crm/utils/__init__.py": GOOD,
				"crm/demo/api.py": GOOD,
			}
		)
		demo, deal, utils = agent_api.get_problems(root)
		self.assertIn("[location] crm.fcrm.doctype.crm_deal.crm_deal.get_deal", deal)
		self.assertIn("move it to crm/api/deal/", deal)
		self.assertIn("[location] crm.demo.api.get_deal", demo)
		self.assertIn("[location] crm.utils.get_deal", utils)
		self.assertIn("move it to the package of its feature: activity, contact,", utils)

	def test_tests_and_patches_are_skipped(self):
		files = {f"{folder}/deal.py": GOOD for folder in ("crm/tests", "crm/patches/v1_0")}
		files["crm/fcrm/doctype/crm_deal/test_crm_deal.py"] = GOOD
		self.assertEqual(agent_api.get_violations(self.make_app(files)), [])

	def test_develop_matches_the_baseline(self):
		self.assertEqual(agent_api.get_problems(agent_api.APP_ROOT), [])
