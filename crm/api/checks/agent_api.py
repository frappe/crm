"""Check every whitelisted method in CRM against the agent-first rules in crm/api/CONVENTIONS.md.

It reads the source with `ast`, so it needs no site and no Frappe. Pre-commit runs it from the app root:
`python crm/api/checks/agent_api.py`. A violation fails unless its line is in the baseline,
and a baseline line that no longer applies fails too, so the baseline only shrinks.
"""

import ast
import builtins
import sys
from dataclasses import dataclass
from pathlib import Path

APP_ROOT = Path(__file__).resolve().parents[3]
BASELINE = "crm/api/agent_api_baseline.txt"
SKIPPED_FOLDERS = ("crm/patches/",)
WRITE_CALLS = {
	"insert",
	"save",
	"delete",
	"delete_doc",
	"set_value",
	"set_single_value",
	"db_set",
	"rename_doc",
}

# Paths that outside callers use never move (frappe/crm#4092, point 3).
OUTSIDE_CALLED = {
	"crm.api.accept_invitation": "the invitation email links to it",
	"crm.api.auth.oauth_providers": "the guest login page calls it",
	"crm.api.booking.book": "the guest booking page calls it",
	"crm.api.booking.cancel_booking": "the guest booking page calls it",
	"crm.api.booking.get_booking": "the guest booking page calls it",
	"crm.api.booking.get_slots": "the guest booking page calls it",
	"crm.api.booking.reschedule_booking": "the guest booking page calls it",
	"crm.api.connector.continue_to_connector": "the AI connector sign-in returns through it",
	"crm.api.connector.return_to_connector": "the AI connector gateway sends users to it",
	"crm.api.form.test_submit_form": "the web form page calls it",
	"crm.api.live_demo.login": "the live demo link signs in through it",
	"crm.api.trial_feedback.receive_trial_feedback": "Frappe Central posts trial feedback to it",
	"crm.integrations.exotel.handler.handle_request": "the Exotel webhook",
	"crm.integrations.twilio.api.twilio_incoming_call_handler": "the Twilio webhook",
	"crm.integrations.twilio.api.update_call_status_info": "the Twilio webhook",
	"crm.integrations.twilio.api.update_recording_info": "the Twilio webhook",
	"crm.integrations.twilio.api.voice": "the Twilio webhook",
}

# The domain packages under crm/api (frappe/crm#4092, point 1).
PACKAGES = (
	"activity",
	"contact",
	"customize",
	"dashboard",
	"deal",
	"home",
	"integrations",
	"lead",
	"lists",
	"me",
	"record",
	"search",
	"settings",
	"team",
)

# The package a method moves to: by its dotted path, else by a module, folder or DocType name in it.
PACKAGE_HINTS = {
	"crm.api.user.change_password": "me",
	"activities": "activity",
	"comment": "activity",
	"crm_call_log": "activity",
	"crm_task": "activity",
	"email": "activity",
	"event": "activity",
	"fcrm_note": "activity",
	"interactions": "activity",
	"reply_alerts": "activity",
	"todo": "activity",
	"contact": "contact",
	"generic_pages": "customize",
	"crm_dashboard": "dashboard",
	"dashboard": "dashboard",
	"digest": "dashboard",
	"crm_deal": "deal",
	"crm_products": "deal",
	"exchange_rate": "deal",
	"home": "home",
	"domain_enrichment": "integrations",
	"erpnext_crm_settings": "integrations",
	"integrations": "integrations",
	"lead_syncing": "integrations",
	"whatsapp": "integrations",
	"crm_lead": "lead",
	"crm_view_settings": "lists",
	"views": "lists",
	"notifications": "me",
	"additional_activities": "record",
	"connections": "record",
	"crm_fields_layout": "record",
	"doc": "record",
	"link_titles": "record",
	"linking_doctypes": "record",
	"page_layout": "record",
	"record": "record",
	"timeline": "record",
	"command_palette": "search",
	"assignment_rule": "settings",
	"automation": "settings",
	"crm_holiday_list": "settings",
	"fcrm_settings": "settings",
	"onboarding": "settings",
	"settings": "settings",
	"availability": "team",
	"crm_invitation": "team",
	"session": "team",
	"user": "team",
}

HOW_TO_FIX = {
	"http-methods": 'Use methods=["GET"] for a read and methods=["POST"] for a write. '
	'["GET", "POST"] needs @frappe.read_only(): a read whose arguments do not fit a query string.',
	"get-writes": 'A GET method must not write. Make it methods=["POST"], or move the write out.',
	"typed-args": "Give every argument a type hint. Take real lists and dicts, not JSON text like `str | dict`.",
	"return-type": "Add a return type hint.",
	"docstring": "Add a docstring: a first line under 80 characters, then one `<argument>: ` line per argument.",
	"location": "A rendering-only method goes in the package's ui.py. See crm/api/CONVENTIONS.md.",
	"ui-only": "Put @ui_only from crm/api/discovery.py on every whitelisted method in a ui.py module, "
	"and on no other method. A method that only CRM's UI calls goes in its package's ui.py.",
	"module-name": "Rename the module: an imported submodule becomes a global of its package and hides the builtin.",
}


@dataclass(frozen=True)
class Violation:
	path: str
	rule: str
	file: str
	line: int
	detail: str

	@property
	def key(self) -> str:
		return f"{self.path}: {self.rule}"

	def __str__(self) -> str:
		return f"{self.file}:{self.line}: [{self.rule}] {self.path}: {self.detail}. {HOW_TO_FIX[self.rule]}"


class WhitelistedMethod:
	"""A module-level function with a `@frappe.whitelist` decorator."""

	def __init__(self, node: ast.FunctionDef | ast.AsyncFunctionDef, module: str, file: str):
		self.node = node
		self.path = f"{module}.{node.name}"
		self.file = file
		self.whitelist = next(d for d in node.decorator_list if is_whitelist(d))

	@property
	def is_wrapper(self) -> bool:
		return any(get_name(getattr(d, "func", d)) == "moved_to" for d in self.node.decorator_list)

	@property
	def is_read_only(self) -> bool:
		return any(get_name(getattr(d, "func", d)) == "read_only" for d in self.node.decorator_list)

	@property
	def is_ui_only(self) -> bool:
		return any(get_name(d) == "ui_only" for d in self.node.decorator_list)

	@property
	def methods_argument(self) -> ast.expr | None:
		keywords = getattr(self.whitelist, "keywords", [])
		return next((k.value for k in keywords if k.arg == "methods"), None)

	@property
	def http_methods(self) -> set[str] | None:
		"""The literal `methods=` list, or None when it is missing or not a literal."""
		value = self.methods_argument
		if not isinstance(value, ast.List | ast.Tuple):
			return None
		if not all(isinstance(e, ast.Constant) and isinstance(e.value, str) for e in value.elts):
			return None
		return {e.value for e in value.elts}

	@property
	def arguments(self) -> list[ast.arg]:
		args = self.node.args
		extra = [a for a in (args.vararg, args.kwarg) if a]
		return args.posonlyargs + args.args + args.kwonlyargs + extra

	def violation(self, rule: str, detail: str, line: int | None = None) -> Violation:
		return Violation(self.path, rule, self.file, line or self.node.lineno, detail)

	def get_violations(self) -> list[Violation]:
		if self.is_wrapper:
			checks = (self.check_http_methods,)
		else:
			checks = (
				self.check_http_methods,
				self.check_get_writes,
				self.check_typed_args,
				self.check_return_type,
				self.check_docstring,
				self.check_location,
				self.check_ui_only,
			)
		return [v for v in (check() for check in checks) if v]

	def check_http_methods(self) -> Violation | None:
		if self.methods_argument is None or self.http_methods == set():
			return self.violation("http-methods", "no methods=, so Frappe takes every HTTP method")
		if self.is_wrapper:
			return None
		methods = self.http_methods
		if methods is None:
			return self.violation("http-methods", "methods= is not a literal list")
		if methods in ({"GET"}, {"POST"}) or (methods == {"GET", "POST"} and self.is_read_only):
			return None
		return self.violation("http-methods", f"methods={sorted(methods)}")

	def check_get_writes(self) -> Violation | None:
		if "GET" not in (self.http_methods or set()):
			return None
		for node in ast.walk(self.node):
			if is_write(node):
				return self.violation(
					"get-writes", f"takes GET but calls {get_name(node.func)}()", node.lineno
				)
		return None

	def check_typed_args(self) -> Violation | None:
		untyped = [a.arg for a in self.arguments if a.annotation is None]
		json_text = [a.arg for a in self.arguments if a.annotation and is_json_text(a.annotation)]
		if untyped:
			return self.violation("typed-args", f"no type hint on {', '.join(untyped)}")
		if json_text:
			return self.violation("typed-args", f"JSON text type on {', '.join(json_text)}")
		return None

	def check_return_type(self) -> Violation | None:
		if self.node.returns is None:
			return self.violation("return-type", "no return type hint")
		return None

	def check_docstring(self) -> Violation | None:
		docstring = ast.get_docstring(self.node)
		if not docstring:
			return self.violation("docstring", "no docstring")
		lines = docstring.splitlines()
		if len(lines[0]) >= 80:
			return self.violation("docstring", "first line is 80 characters or longer")
		missing = [a.arg for a in self.arguments if not any(line.startswith(f"{a.arg}: ") for line in lines)]
		if missing:
			return self.violation("docstring", f"no unindented line for {', '.join(missing)}")
		return None

	def check_location(self) -> Violation | None:
		in_package = self.file.startswith("crm/api/") and self.file.count("/") >= 3
		if in_package or self.path in OUTSIDE_CALLED:
			return None
		return self.violation("location", f"outside crm/api/<package>/; {get_move_hint(self.path)}")

	def check_ui_only(self) -> Violation | None:
		in_ui_module = self.file.endswith("/ui.py")
		if in_ui_module and not self.is_ui_only:
			return self.violation("ui-only", "no @ui_only in a ui.py module")
		if self.is_ui_only and not in_ui_module:
			return self.violation("ui-only", "@ui_only outside a ui.py module")
		return None


def get_move_hint(path: str) -> str:
	parts = path.split(".")[1:-1]
	hints = {**{p: p for p in PACKAGES}, **PACKAGE_HINTS}
	package = hints.get(path) or next((hints[p] for p in reversed(parts) if p in hints), None)
	if package:
		return f"move it to crm/api/{package}/"
	return f"move it to the package of its feature: {', '.join(PACKAGES)}"


def get_name(node: ast.expr) -> str | None:
	if isinstance(node, ast.Attribute):
		return node.attr
	if isinstance(node, ast.Name):
		return node.id
	return None


def is_whitelist(decorator: ast.expr) -> bool:
	return get_name(getattr(decorator, "func", decorator)) == "whitelist"


def is_write(node: ast.AST) -> bool:
	"""A call that writes data; a cache write like `frappe.cache.set_value` is not one."""
	if not isinstance(node, ast.Call) or get_name(node.func) not in WRITE_CALLS:
		return False
	receiver = getattr(node.func, "value", None)
	return get_name(getattr(receiver, "func", receiver)) != "cache"


def is_json_text(annotation: ast.expr) -> bool:
	"""A `str` that may also hold a list or dict is JSON text, like `str | list` or `Union[str, dict]`."""
	if isinstance(annotation, ast.Constant) and isinstance(annotation.value, str):
		try:
			annotation = ast.parse(annotation.value, mode="eval").body
		except SyntaxError:
			return False
	members = {
		get_name(getattr(m, "value", m) if isinstance(m, ast.Subscript) else m)
		for m in union_members(annotation)
	}
	return "str" in members and bool(members & {"list", "dict", "List", "Dict"})


def union_members(annotation: ast.expr) -> list[ast.expr]:
	if isinstance(annotation, ast.BinOp) and isinstance(annotation.op, ast.BitOr):
		return union_members(annotation.left) + union_members(annotation.right)
	if isinstance(annotation, ast.Subscript) and get_name(annotation.value) in ("Union", "Optional"):
		inner = annotation.slice
		return [m for e in getattr(inner, "elts", [inner]) for m in union_members(e)]
	return [annotation]


def get_module(file: str) -> str:
	parts = Path(file).with_suffix("").parts
	return ".".join(parts[:-1] if parts[-1] == "__init__" else parts)


def get_file_violations(source: str, file: str) -> list[Violation]:
	"""The violations in one source file; `file` is its path from the app root."""
	module = get_module(file)
	violations = []
	for node in get_module_functions(ast.parse(source, file)):
		if any(is_whitelist(d) for d in node.decorator_list):
			violations += WhitelistedMethod(node, module, file).get_violations()
	return violations


def get_module_functions(node: ast.AST):
	"""Functions defined at module level, also inside `if` or `try`; not methods or nested functions."""
	for child in ast.iter_child_nodes(node):
		if isinstance(child, ast.FunctionDef | ast.AsyncFunctionDef):
			yield child
		elif not isinstance(child, ast.ClassDef):
			yield from get_module_functions(child)


def get_module_name_violations(root: Path) -> list[Violation]:
	violations = []
	for path in sorted((root / "crm/api").rglob("*")):
		name = path.stem if path.suffix == ".py" else path.name
		is_module = path.suffix == ".py" or (path / "__init__.py").exists()
		if is_module and name in dir(builtins):
			file = path.relative_to(root).as_posix()
			violations.append(Violation(get_module(file), "module-name", file, 1, f"`{name}` is a builtin"))
	return violations


def is_checked(file: str) -> bool:
	name = file.rsplit("/", 1)[-1]
	return not (file.startswith(SKIPPED_FOLDERS) or "/tests/" in file or name.startswith("test_"))


def get_violations(root: Path) -> list[Violation]:
	violations = get_module_name_violations(root)
	for path in sorted((root / "crm").rglob("*.py")):
		file = path.relative_to(root).as_posix()
		if is_checked(file):
			violations += get_file_violations(path.read_text(), file)
	return violations


def read_baseline(root: Path) -> set[str]:
	lines = (root / BASELINE).read_text().splitlines()
	return {line.strip() for line in lines if line.strip() and not line.startswith("#")}


def get_problems(root: Path) -> list[str]:
	"""New violations, then baseline lines that no longer apply."""
	violations = get_violations(root)
	baseline = read_baseline(root)
	problems = [str(v) for v in violations if v.key not in baseline]
	stale = sorted(baseline - {v.key for v in violations})
	problems += [f"{BASELINE}: `{line}` no longer applies. Delete the line." for line in stale]
	return problems


def main() -> int:
	problems = get_problems(APP_ROOT)
	for problem in problems:
		print(problem)
	if problems:
		print(
			f"\n{len(problems)} agent-first API problems. Rules: crm/api/CONVENTIONS.md (Checked automatically). "
			f"Never add lines to {BASELINE}: fix the method."
		)
	return 1 if problems else 0


if __name__ == "__main__":
	sys.exit(main())
