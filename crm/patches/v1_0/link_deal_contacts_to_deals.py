import frappe
from frappe.query_builder.functions import Max
from frappe.utils import now
from pypika.terms import ExistsCriterion


def execute():
	"""Link each deal's contacts to the deal, as new deals do, so ERPNext quotations find them."""
	pairs = _unlinked_pairs()
	if not pairs:
		return
	next_idx = _next_idx({contact for contact, _deal in pairs})
	timestamp = now()
	rows = []
	for contact, deal in pairs:
		rows.append(
			(
				frappe.generate_hash(),
				contact,
				"Contact",
				"links",
				next_idx[contact],
				"CRM Deal",
				deal,
				timestamp,
				timestamp,
				"Administrator",
				"Administrator",
			)
		)
		next_idx[contact] += 1
	fields = [
		"name",
		"parent",
		"parenttype",
		"parentfield",
		"idx",
		"link_doctype",
		"link_name",
		"creation",
		"modified",
		"owner",
		"modified_by",
	]
	frappe.db.bulk_insert("Dynamic Link", fields, rows)


def _unlinked_pairs() -> list[tuple[str, str]]:
	Row = frappe.qb.DocType("CRM Contacts")
	Contact = frappe.qb.DocType("Contact")
	Link = frappe.qb.DocType("Dynamic Link")
	linked = (
		frappe.qb.from_(Link)
		.select(Link.name)
		.where(
			(Link.parenttype == "Contact")
			& (Link.parent == Row.contact)
			& (Link.link_doctype == "CRM Deal")
			& (Link.link_name == Row.parent)
		)
	)
	query = (
		frappe.qb.from_(Row)
		.join(Contact)
		.on(Contact.name == Row.contact)
		.select(Row.contact, Row.parent)
		.distinct()
		.where((Row.parenttype == "CRM Deal") & ExistsCriterion(linked).negate())
	)
	return [tuple(row) for row in query.run()]


def _next_idx(contacts: set[str]) -> dict[str, int]:
	Link = frappe.qb.DocType("Dynamic Link")
	query = (
		frappe.qb.from_(Link)
		.select(Link.parent, Max(Link.idx))
		.where((Link.parenttype == "Contact") & Link.parent.isin(list(contacts)))
		.groupby(Link.parent)
	)
	last = dict(query.run())
	return {contact: (last.get(contact) or 0) + 1 for contact in contacts}
