import frappe


def execute():
	"""Give each deal with no logo its organization's logo, as fetch_if_empty now does on save."""
	frappe.db.sql(
		"""
		update `tabCRM Deal` as deal
		set organization_logo = (
			select organization.organization_logo from `tabCRM Organization` as organization
			where organization.name = deal.organization
		)
		where coalesce(deal.organization_logo, '') = ''
			and deal.organization in (
				select name from `tabCRM Organization` where coalesce(organization_logo, '') != ''
			)
		"""
	)
