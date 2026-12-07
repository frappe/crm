import frappe


def execute():
	"""Give each deal with no logo its organization's logo, as fetch_if_empty now does on save."""
	organizations = frappe.get_all(
		"CRM Organization",
		filters={"organization_logo": ["is", "set"]},
		fields=["name", "organization_logo"],
	)
	for organization in organizations:
		frappe.db.set_value(
			"CRM Deal",
			{"organization": organization.name, "organization_logo": ["is", "not set"]},
			"organization_logo",
			organization.organization_logo,
			update_modified=False,
		)
