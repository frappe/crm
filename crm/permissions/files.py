# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe.query_builder.functions import IfNull
from pypika import Criterion
from pypika.terms import LiteralValue

RECORD_DOCTYPES = (
	"CRM Lead",
	"CRM Deal",
	"CRM Call Log",
	"FCRM Note",
	"CRM Task",
	"WA Message",
	"Data Import",
)


def get_permission_query_conditions(user: str | None = None) -> str:
	"""List a record's files only for those who can read the record.

	Frappe's own File condition, which also applies, checks the role's read on the doctype but
	not the doctype's `permission_query_conditions`.
	"""
	user = user or frappe.session.user
	conditions = {
		doctype: get_record_conditions(doctype, user)
		for doctype in RECORD_DOCTYPES
		if frappe.db.exists("DocType", doctype, cache=True)
	}
	restricted = {doctype: condition for doctype, condition in conditions.items() if condition}
	if not restricted:
		return ""

	File = frappe.qb.DocType("File")
	rules = [
		IfNull(File.attached_to_doctype, "").notin(list(restricted)),
		File.owner == user,
		File.name.isin(shared_names_query("File", user)),
	]
	for doctype, condition in restricted.items():
		Record = frappe.qb.DocType(doctype)
		readable = frappe.qb.from_(Record).select(Record.name).where(LiteralValue(condition))
		rules.append(
			(File.attached_to_doctype == doctype)
			& (
				File.attached_to_name.isin(readable)
				| File.attached_to_name.isin(shared_names_query(doctype, user))
			)
		)
	return Criterion.any(rules).get_sql(with_namespace=True, quote_char="`", secondary_quote_char="'")


def get_record_conditions(doctype: str, user: str) -> str:
	"""The doctype's own list conditions for the user; empty when they hide nothing."""
	methods = frappe.get_hooks("permission_query_conditions").get(doctype, [])
	# nosemgrep: frappe-codeinjection-eval -- the methods come from hooks
	conditions = [frappe.call(frappe.get_attr(method), user) for method in methods]
	return " and ".join(f"({condition})" for condition in conditions if condition)


def shared_names_query(doctype: str, user: str):
	Share = frappe.qb.DocType("DocShare")
	return (
		frappe.qb.from_(Share)
		.select(Share.share_name)
		.where((Share.share_doctype == doctype) & (Share.read == 1))
		.where((Share.user == user) | (Share.everyone == 1))
	)
