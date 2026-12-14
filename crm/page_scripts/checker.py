import json
import os
import shutil
import subprocess

import frappe
from frappe import _

# one ES module built by `yarn build:checker` in frontend/; it imports nothing
CHECKER_PATH = os.path.join(os.path.dirname(__file__), "checker", "checker.mjs")
# a check takes about 60 ms; the limit only stops a stuck `node` from holding the request
CHECKER_TIMEOUT = 10


class CheckerUnavailable(Exception):
	"""Node is missing, or the checker did not finish or answer."""


def run_checker(request: dict) -> dict | list:
	"""The parsed answer of the Node checker to one request. The checker parses scripts and never runs them."""
	node = shutil.which("node")
	if not node:
		raise CheckerUnavailable(
			_("Node.js is not installed on this server, so page scripts cannot be checked")
		)
	# the flag makes any `new Function` or `eval` in the checker fail instead of running
	command = [node, "--disallow-code-generation-from-strings", CHECKER_PATH]
	try:
		process = subprocess.run(  # nosemgrep: frappe-subprocess-exec
			command,
			input=json.dumps(request),
			capture_output=True,
			text=True,
			encoding="utf-8",
			timeout=CHECKER_TIMEOUT,
		)
	except subprocess.TimeoutExpired:
		raise CheckerUnavailable(
			_("The page script checker did not finish in {0} seconds").format(CHECKER_TIMEOUT)
		) from None
	except OSError as error:
		raise checker_failed(str(error)) from None
	if process.returncode:
		raise checker_failed(process.stderr)
	try:
		return json.loads(process.stdout)
	except ValueError:
		raise checker_failed(process.stdout) from None


def checker_failed(detail: str) -> CheckerUnavailable:
	"""`detail` can hold server paths, so it goes to the Error Log, not to the caller."""
	frappe.log_error(title=_("The page script checker failed"), message=detail, defer_insert=True)
	return CheckerUnavailable(_("The page script checker failed. The Error Log has the details."))
