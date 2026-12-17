import inspect
import re
from collections.abc import Callable, Hashable

import frappe
from frappe import _
from frappe.core.doctype.server_script.server_script_utils import get_server_script_map
from frappe.utils.safe_exec import is_safe_exec_enabled

METHOD_PATH = re.compile(r"^[A-Za-z_]\w*(\.[A-Za-z_]\w*)+$")
MAX_SIGNATURE_LENGTH = 300
VARIABLE_KINDS = (inspect.Parameter.VAR_POSITIONAL, inspect.Parameter.VAR_KEYWORD)


def get_api_script_names() -> list[str]:
	"""The names a page script may call as enabled API Server Scripts; none while server scripts are off.

	Frappe files every other non-DocType-Event script (a Scheduler Event) under `_api` too, with no name.
	"""
	if not is_safe_exec_enabled():
		return []
	return sorted(name for name in get_server_script_map().get("_api", {}) if name)


class MethodCall:
	"""A server method a page script calls by path or by an API Server Script's name, with the argument names it sends when the checker read them.

	`arguments` is {names, complete, engine?}: `engine` holds the names a `run` path gets from the page.
	"""

	def __init__(self, path: str, arguments: dict | None = None):
		self.path = path
		self.arguments = arguments

	def get_problem(self) -> dict | None:
		"""{code, message, known?} when the call cannot work, else None."""
		if self.is_server_script:
			return self.get_server_script_problem()
		if message := self.get_path_problem():
			return {"code": "unknown_method", "message": message}
		return self.get_arguments_problem()

	@property
	def target(self) -> str:
		"""The path that runs, after override_whitelisted_methods."""
		return frappe.override_whitelisted_method(self.path)

	@property
	def is_server_script(self) -> bool:
		"""frappe.handler.execute_cmd runs an API Server Script of this name before a Python method."""
		return self.target in get_server_script_map().get("_api", {})

	def get_server_script_problem(self) -> dict | None:
		"""A Server Script has no signature to check; it runs only while server scripts are on."""
		if is_safe_exec_enabled():
			return None
		message = _(
			"'{0}' is an API Server Script, but server scripts are off on this site (server_script_enabled)"
		).format(self.target)
		return {"code": "unknown_method", "message": message}

	def get_path_problem(self) -> str | None:
		if not METHOD_PATH.match(self.path):
			return _(
				"'{0}' is neither a method path such as app.module.method nor an enabled API Server Script"
			).format(self.path)
		try:
			method = frappe.get_attr(self.target)
		except Exception:
			return _("No method '{0}' and no enabled API Server Script of that name on this site").format(
				self.target
			)
		# a path can name a module, a list or any other attribute; only a whitelisted function runs
		if not (callable(method) and isinstance(method, Hashable) and method in frappe.whitelisted):
			return _("'{0}' is not a whitelisted method").format(self.target)
		return None

	def get_arguments_problem(self) -> dict | None:
		signature = get_signature(frappe.get_attr(self.target)) if self.arguments else None
		if signature is None:
			return None
		parameters = list(signature.parameters.values())
		missing = self.get_missing(parameters)
		not_taken = self.get_not_taken(parameters)
		if not missing and not not_taken:
			return None
		message = self.get_arguments_message(signature, missing, not_taken)
		known = [parameter.name for parameter in parameters if parameter.kind not in VARIABLE_KINDS]
		return {"code": "method_arguments", "message": message, "known": known}

	def get_missing(self, parameters: list[inspect.Parameter]) -> list[str]:
		"""Required parameters the call does not send: a certain failure at the call."""
		if not self.arguments["complete"]:
			return []
		given = {*self.arguments["names"], *self.arguments.get("engine", [])}
		return [
			parameter.name
			for parameter in parameters
			if parameter.kind not in VARIABLE_KINDS
			and parameter.default is inspect.Parameter.empty
			and parameter.name not in given
		]

	def get_not_taken(self, parameters: list[inspect.Parameter]) -> list[str]:
		"""Names the script sends that the method drops; a method with no parameters may read form_dict."""
		names = {parameter.name for parameter in parameters if parameter.kind not in VARIABLE_KINDS}
		if not names or any(parameter.kind == inspect.Parameter.VAR_KEYWORD for parameter in parameters):
			return []
		return [name for name in dict.fromkeys(self.arguments["names"]) if name not in names]

	def get_arguments_message(
		self, signature: inspect.Signature, missing: list[str], not_taken: list[str]
	) -> str:
		parts = [_("'{0}' takes {1}.").format(self.path, format_signature(signature))]
		if missing:
			parts.append(_("Missing: {0}.").format(", ".join(missing)))
		if not_taken:
			parts.append(_("Not taken: {0}.").format(", ".join(not_taken)))
		if engine := self.arguments.get("engine"):
			sent = "{" + ", ".join(engine) + "}"
			parts.append(
				_(
					"run as a method path sends {0} plus the input values; use a function with page.call for other arguments."
				).format(sent)
			)
		return " ".join(parts)


def get_signature(method: Callable) -> inspect.Signature | None:
	"""The signature frappe.call matches arguments against, or None when it cannot be read."""
	try:
		return inspect.signature(method)
	except (ValueError, TypeError, NameError):
		return None


def format_signature(signature: inspect.Signature) -> str:
	text = str(signature.replace(return_annotation=inspect.Signature.empty))
	return text if len(text) <= MAX_SIGNATURE_LENGTH else text[: MAX_SIGNATURE_LENGTH - 4] + "...)"
