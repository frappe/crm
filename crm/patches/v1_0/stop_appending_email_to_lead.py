import frappe


def execute():
	"""Leave lead creation to the account's "Create Lead from Incoming Emails" setting.

	Accounts that pull mail keep creating leads, now through that setting.
	"""
	if not frappe.db.has_column("Email Account", "create_lead_from_incoming_email"):
		return

	accounts = set(frappe.get_all("Email Account", {"append_to": "CRM Lead"}, pluck="name"))
	accounts.update(
		frappe.get_all(
			"IMAP Folder", {"parenttype": "Email Account", "append_to": "CRM Lead"}, pluck="parent"
		)
	)

	for name in accounts:
		if frappe.db.get_value("Email Account", name, "enable_incoming"):
			frappe.db.set_value("Email Account", name, "create_lead_from_incoming_email", 1)

	frappe.db.set_value("Email Account", {"append_to": "CRM Lead"}, "append_to", None)
	frappe.db.set_value(
		"IMAP Folder", {"parenttype": "Email Account", "append_to": "CRM Lead"}, "append_to", None
	)
	frappe.clear_cache(doctype="Email Account")
