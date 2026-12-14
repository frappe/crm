from typing import Literal

import frappe
from frappe import _
from frappe.utils import escape_html

from crm.page_scripts import context
from crm.page_scripts import save as script_save
from crm.page_scripts.check import ScriptCheck
from crm.page_scripts.rows import ScriptRows


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_script_context(doctype: str, view: Literal["Form", "List", "Kanban", "Cards"] = "Form") -> dict:
	"""Return the rules for a page script and what it can use on a doctype's page.

	Returns {rules, views, keys, properties, handlers, page, doc or row, apiServerScripts, script, other_scripts}.
	views is the doctype's views.json: views, the list page's view types, default_view, the one it
	opens on until the user sets their own default, and record: "dialog" when a record opens in a
	dialog. doc (Form) is the doctype's fields as name:type, grouped by the tab or side panel that
	shows them; row (List, Kanban, Cards) is the fields a row loads, those a script adds to fetch,
	and options: each Select field's values, the keys a column's badge, icon or tooltip map takes.
	script is the site's script {name, script}, the row that wins on the page, or null; other_scripts are the others, with a summary.
	Kanban and Cards have no page: no card function gets one.
	apiServerScripts (Form, List) is {names, total?}: the enabled API Server Scripts page.call and run
	may name, sorted, at most 50; total is the count when the list is cut.
	doctype: the doctype whose page the script is for, such as CRM Deal.
	view: Form (the record page), List (the list page), Kanban (the kanban board's cards) or Cards
		(the Cards view's cards: CRM's own cards.js, which save_script does not take).
	"""
	frappe.only_for("System Manager")
	context.check_page_doctype(doctype)
	return context.get_script_context(doctype, view)


@frappe.whitelist(methods=["GET", "POST"])
@frappe.read_only()
def check_script(
	doctype: str,
	view: Literal["Form", "List", "Kanban", "Cards"],
	script: str,
	name: str | None = None,
	new_name: str | None = None,
) -> dict:
	"""Return the problems of a page script and a one-line summary of what it does.

	Returns {problems, summary}: each problem is {level, path, code, message, known?, line?}.
	A read: POST is allowed because a script is too long for a query string.
	doctype: the doctype whose page the script is for.
	view: Form (the record page), List (the list page), Kanban (the kanban board's cards) or Cards
		(a cards.js).
	script: the script's source, a module with one `export default { ... }`.
	name: the script row the draft changes, as save_script takes it; none for a new script.
	new_name: the name the draft saves under; an error when blank or another script has it.
	"""
	frappe.only_for("System Manager")
	context.check_page_doctype(doctype)
	check = ScriptCheck(doctype, view, script).run()
	name_problem = script_save.get_name_problem(name, new_name)
	problems = [*check.problems, name_problem] if name_problem else check.problems
	return {"problems": problems, "summary": check.summary}


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_scripts(
	doctype: str, view: Literal["Form", "List", "Kanban"] = "Form", with_script: bool = False
) -> list[dict]:
	"""Return a page's scripts, the one that wins first.

	Returns [{name, enabled, priority, format, is_standard, summary, script?}]: every CRM Form Script
	row of the doctype and view, on or off. The page runs CRM's own file first, then the rows from the
	last of this list to the first, so where two set the same thing the higher row wins. format is
	"page" (export default { ... }) or "old" (a class or setupForm script, not checked).
	doctype: the doctype whose page the scripts are for, such as CRM Deal.
	view: Form (the record page), List (the list page) or Kanban (the kanban board's cards).
	with_script: also return each row's source as script.
	"""
	frappe.only_for("System Manager")
	context.check_page_doctype(doctype)
	return ScriptRows(doctype, view).get_listed_rows(with_script)


@frappe.whitelist(methods=["POST"])
def save_script(
	doctype: str,
	view: Literal["Form", "List", "Kanban"],
	script: str | None = None,
	name: str | None = None,
	new_name: str | None = None,
	enabled: bool | None = None,
) -> dict:
	"""Check a page script and save it, by default as the site's script for the page.

	Returns {saved, name, summary, problems}: with an error-level problem nothing is saved,
	saved is false and name is null. Without name or new_name it writes the site's script, enabled.
	A changed script is checked, except an old-format row's that stays old-format.
	CRM's standard rows only take enabled.
	doctype: the doctype whose page the script is for.
	view: Form (the record page), List (the list page) or Kanban (the kanban board's cards).
	script: the script's source, a module with one `export default { ... }`; leave out to keep a
		named row's source.
	name: the row to change, from get_scripts.
	new_name: a new row's name, or the name to rename the row called name to.
	enabled: whether the page runs the script; a named row keeps its state when left out.
	"""
	frappe.only_for("System Manager")
	context.check_page_doctype(doctype)
	return script_save.save_script(doctype, view, script, name, new_name, enabled)


@frappe.whitelist(methods=["POST"])
def reorder_scripts(doctype: str, view: Literal["Form", "List", "Kanban"], names: list[str]) -> list[dict]:
	"""Set the order a page's scripts win in: the first name wins.

	Returns the rows as get_scripts does, in the new order. Priorities become 10, 20, 30, ...
	from the last name up.
	doctype: the doctype whose page the scripts are for.
	view: Form (the record page), List (the list page) or Kanban (the kanban board's cards).
	names: every script of the page once, in the new order, from get_scripts.
	"""
	frappe.only_for("System Manager")
	context.check_page_doctype(doctype)
	ScriptRows(doctype, view).reorder(names)
	return ScriptRows(doctype, view).get_listed_rows()


@frappe.whitelist(methods=["POST"])
def delete_script(name: str) -> dict:
	"""Delete one of a page's scripts.

	Returns {name, deleted}. CRM's standard rows cannot be deleted, only switched off.
	name: the script's name, from get_scripts.
	"""
	frappe.only_for("System Manager")
	doc = frappe.get_doc("CRM Form Script", name)
	if doc.is_standard:
		frappe.throw(_("'{0}' comes with CRM: switch it off instead.").format(escape_html(name)))
	doc.delete()
	return {"name": name, "deleted": True}
