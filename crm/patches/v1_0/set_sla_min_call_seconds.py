import frappe


def execute():
	# A new field's default only applies to new sites.
	frappe.db.set_single_value("FCRM Settings", "sla_min_call_seconds", 30)
