import frappe
from frappe import _
from frappe.utils import escape_html

from crm.page_scripts.check import ScriptCheck
from crm.page_scripts.rows import ScriptRows, get_old_summaries
from crm.page_scripts.source import is_page_script


def save_script(
	doctype: str,
	view: str,
	script: str | None = None,
	name: str | None = None,
	new_name: str | None = None,
	enabled: bool | None = None,
) -> dict:
	"""Check a changed script and save it (see ScriptRows.save for which row); returns {saved, name, summary, problems}.

	An old-format row that stays old-format is saved without a check. An error-level problem saves nothing.
	"""
	rows = ScriptRows(doctype, view)
	row = rows.get_row(name) if name else None
	if script is None:
		if not row:
			frappe.throw(_("A new script needs its source: pass script."))
		script = row.script or ""
	if row and row.is_standard and script != (row.script or ""):
		frappe.throw(_("'{0}' comes with CRM: duplicate it to change it.").format(escape_html(row.name)))
	check = get_check(doctype, view, script, row)
	result = {"saved": False, "name": None, "summary": "", "problems": []}
	if check:
		result.update(summary=check.summary, problems=check.problems)
		if check.has_errors:
			return result
	saved = rows.save(script, check, name=name, new_name=new_name, enabled=enabled)
	if not check:
		# no check means a named row with the same script, or an old-format one
		old = not is_page_script(script)
		result["summary"] = get_old_summaries([frappe._dict(script=script)])[0] if old else row.summary or ""
	return {**result, "saved": True, "name": saved}


def get_name_problem(name: str | None, new_name: str | None) -> dict | None:
	"""An error when `new_name` is blank or another script has it; `name` is the row it renames."""
	if new_name is None:
		return None
	new_name = new_name.strip()
	if not new_name:
		message, code = _("A script needs a name."), "name_missing"
	elif new_name != name and frappe.db.exists("CRM Form Script", new_name):
		message, code = _("Another script is named '{0}'.").format(escape_html(new_name)), "name_taken"
	else:
		return None
	return {"level": "error", "path": "name", "code": code, "message": message}


def get_check(doctype: str, view: str, script: str, row: dict | None) -> ScriptCheck | None:
	"""The check a save needs: none when the script is unchanged or an old-format row stays old-format."""
	if row and script == (row.script or ""):
		return None
	if row and not is_page_script(row.script) and not is_page_script(script):
		return None
	return ScriptCheck(doctype, view, script).run()
