from typing import Literal

import frappe

from crm.page_scripts import context
from crm.page_scripts.check import ScriptCheck
from crm.page_scripts.rows import ScriptRows


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_script_context(
	doctype: str, view: Literal["Form", "List"] = "Form", format: Literal["json", "ts"] = "json"
) -> dict:
	"""Return the rules for a page script and what it can use on a doctype's page.

	Returns {rules, keys, properties, handlers, page, doc, script, other_scripts}. doc is the
	doctype's fields as name:type, grouped by the tab or side panel that shows them. script is
	the site's script {name, script} or null; other_scripts are the others, with a summary.
	doctype: the doctype whose page the script is for, such as CRM Deal.
	view: Form (the record page) or List.
	format: json, or ts for {rules, types, doc, script, other_scripts}: TypeScript declarations.
	"""
	frappe.only_for("System Manager")
	context.check_page_doctype(doctype)
	return context.get_script_context(doctype, view, format)


@frappe.whitelist(methods=["GET", "POST"])
@frappe.read_only()
def check_script(doctype: str, view: Literal["Form", "List"], script: str) -> dict:
	"""Return the problems of a page script and a one-line summary of what it does.

	Returns {problems, summary}: each problem is {level, path, code, message, known?, line?}.
	A read: POST is allowed because a script is too long for a query string.
	doctype: the doctype whose page the script is for.
	view: Form (the record page) or List.
	script: the script's source, a module with one `export default { ... }`.
	"""
	frappe.only_for("System Manager")
	context.check_page_doctype(doctype)
	check = ScriptCheck(doctype, view, script).run()
	return {"problems": check.problems, "summary": check.summary}


@frappe.whitelist(methods=["POST"])
def save_script(doctype: str, view: Literal["Form", "List"], script: str) -> dict:
	"""Check a page script and save it as the site's script for the page, enabled.

	Returns {saved, name, summary, problems}: with an error-level problem nothing is saved,
	saved is false and name is null. Standard and old-format scripts are never changed.
	doctype: the doctype whose page the script is for.
	view: Form (the record page) or List.
	script: the script's source, a module with one `export default { ... }`.
	"""
	frappe.only_for("System Manager")
	context.check_page_doctype(doctype)
	check = ScriptCheck(doctype, view, script).run()
	result = {"saved": False, "name": None, "summary": check.summary, "problems": check.problems}
	if check.has_errors:
		return result
	name = ScriptRows(doctype, view).save(script, check)
	return {**result, "saved": True, "name": name}
