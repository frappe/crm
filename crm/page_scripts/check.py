from crm.page_scripts.apps import PageApps
from crm.page_scripts.checker import CheckerUnavailable, run_checker
from crm.page_scripts.fields import ListFields
from crm.page_scripts.methods import MethodCall
from crm.page_scripts.names import SiteNames
from crm.page_scripts.rows import ScriptRows
from crm.page_scripts.schema import PageSchema
from crm.page_scripts.source import is_page_script
from crm.page_scripts.summary import ITEM_LABELS, get_summary

MAX_SCRIPT_LENGTH = 100_000
PROBLEM_KEYS = ("level", "path", "code", "message", "known", "line")


class ScriptCheck:
	"""The checker's verdict on one page script for a doctype and view: problems and a one-line summary."""

	def __init__(self, doctype: str, view: str, script: str):
		self.schema = PageSchema(doctype, view)
		self.script = script or ""
		self.problems = []
		self.summary = ""

	@property
	def has_errors(self) -> bool:
		return any(problem["level"] == "error" for problem in self.problems)

	@property
	def error_messages(self) -> list[str]:
		return [f"{p['path']}: {p['message']}".lstrip(": ") for p in self.problems if p["level"] == "error"]

	def run(self) -> "ScriptCheck":
		if problem := self.get_input_problem():
			self.add(problem)
			return self
		names = SiteNames(self.schema)
		try:
			result = run_checker(self.get_request(names))
		except CheckerUnavailable as error:
			self.add({"path": "", "code": "checker_unavailable", "message": str(error)})
			return self
		for problem in result["problems"]:
			self.add(problem)
		for method in result["methods"]:
			self.check_method(method)
		if result["definition"] is not None:
			builtin = {key: names.get_builtin_names(key) for key in ITEM_LABELS if key in self.schema.keys}
			if "tabs" in builtin:
				builtin["tabs"] = list(dict.fromkeys(builtin["tabs"] + result.get("appTabs", [])))
			self.summary = get_summary(result["definition"], builtin)
		return self

	def get_input_problem(self) -> dict | None:
		if not self.schema.is_supported:
			message = f"{self.schema.view} page scripts are not supported yet"
			return {"level": "error", "path": "", "code": "not_on_page", "message": message}
		if len(self.script) > MAX_SCRIPT_LENGTH:
			message = f"The script is longer than {MAX_SCRIPT_LENGTH} characters"
			return {"path": "", "code": "too_long", "message": message}
		if not is_page_script(self.script):
			message = "The default export must be an object literal: export default { ... }"
			return {"path": "", "code": "no_default_export", "message": message}
		return None

	def get_request(self, names: SiteNames) -> dict:
		request = {
			"mode": "check",
			"source": self.script,
			"schema": self.schema.json,
			"doctype": self.schema.doctype,
			"view": self.schema.view,
			"page": self.schema.page,
			"knownNames": names.get_known_names(),
			"docFields": names.doc_fields,
			"tables": list(names.tables),
			**self.get_app_request(),
		}
		if self.schema.view == "Form":
			return request
		fields = ListFields(self.schema)
		return {
			**request,
			"knownNames": {"fields": fields.names},
			"rowFields": fields.default_names,
			"selectOptions": fields.select_options,
			"fetchSources": self.get_fetch_sources(),
			**({"fieldTypes": fields.field_types} if self.schema.view == "Cards" else {}),
		}

	def get_app_request(self) -> dict:
		"""The installed apps' commands, the bench's other apps, and the views.json of a doctype another app owns."""
		apps = PageApps()
		request = {"commands": apps.get_commands(), "otherApps": apps.other_apps}
		views = apps.get_views(self.schema.doctype)
		return {**request, "views": views} if views is not None else request

	def get_fetch_sources(self) -> list[str]:
		"""The doctype's other enabled List page scripts: the rows load their `fetch` too."""
		rows = ScriptRows(self.schema.doctype, "List")
		replaced = rows.site_row if self.schema.view == "List" else None
		return [
			row.script
			for row in rows.rows
			if row.enabled and row is not replaced and is_page_script(row.script)
		]

	def check_method(self, method: dict):
		if problem := MethodCall(method["method"], method.get("arguments")).get_problem():
			self.add({**problem, "path": method["path"], "line": method["line"]})

	def add(self, problem: dict):
		problem = {
			**problem,
			"level": problem.get("level") or self.schema.levels.get(problem["code"], "error"),
		}
		self.problems.append({key: problem[key] for key in PROBLEM_KEYS if problem.get(key) is not None})
