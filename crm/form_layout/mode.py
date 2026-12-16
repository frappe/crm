"""The DocType page's two modes, and who may open a doctype in each.

Design changes the DocType itself: a standard doctype's app files (developer mode only), a custom
doctype's own definition. Customize saves this site's changes (Custom Fields, Property Setters, CRM
layouts). A core doctype opens in Customize as before: CRM layouts change, fields and settings stay locked.
"""

from typing import Literal

import frappe
from frappe import _
from frappe.model import core_doctypes_list

Mode = Literal["Customize", "Design"]
MODES = ("Customize", "Design")


def get_modes(doctype: str) -> list[dict]:
	"""Both modes, Customize first, each with why this user cannot open the doctype in it, or None."""
	return [{"mode": mode, "refusal": get_mode_refusal(doctype, mode)} for mode in MODES]


def get_served_mode(doctype: str, mode: str | None = None) -> str:
	"""The mode the page opens in: `mode` when allowed, else Customize when allowed, else Design.

	A refused `mode` throws, but when neither mode applies (a standard Single without developer mode)
	Design is served read-only, so the page can show the doctype and say why.
	"""
	if mode and mode not in MODES:
		frappe.throw(_("{0} is not a mode: use Customize or Design.").format(mode), frappe.ValidationError)
	allowed = [each for each in MODES if not get_mode_refusal(doctype, each)]
	if not allowed and mode in (None, "Design"):
		return "Design"
	if mode is None:
		return allowed[0]
	if refusal := get_mode_refusal(doctype, mode):
		frappe.throw(refusal, frappe.PermissionError)
	return mode


def check_design(doctype: str):
	"""Throw unless the user may change `doctype` in Design mode."""
	if refusal := get_mode_refusal(doctype, "Design"):
		frappe.throw(refusal, frappe.PermissionError)


def edits_doctype(doctype: str, mode: str | None) -> bool:
	"""True when field changes go to the DocType itself: in Design, and always on a custom doctype."""
	return mode == "Design" or bool(frappe.get_meta(doctype).custom)


def get_mode_refusal(doctype: str, mode: str) -> str | None:
	custom, issingle = frappe.db.get_value("DocType", doctype, ["custom", "issingle"]) or (None, None)
	if custom is None:
		frappe.throw(_("DocType {0} not found").format(doctype), frappe.DoesNotExistError)
	if mode == "Design":
		return get_design_refusal(doctype, custom)
	if custom:
		return _("{0} is a custom DocType: it opens in Design mode.").format(doctype)
	if issingle and doctype not in core_doctypes_list:
		return _("A standard Single opens only in Design mode.")
	return None


def get_design_refusal(doctype: str, custom: int) -> str | None:
	if "System Manager" not in frappe.get_roles():
		return _("Design mode needs the System Manager role.")
	if doctype in core_doctypes_list:
		return _("{0} is one of Frappe's core DocTypes: CRM does not change it.").format(doctype)
	if not custom and not frappe.conf.developer_mode:
		return _("Design mode on a standard DocType needs developer mode.")
	return None
