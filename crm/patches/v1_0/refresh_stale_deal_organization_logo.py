import frappe


def execute():
	"""Give each deal its organization's logo where the organization has one and the deal shows another."""
	frappe.db.sql(
		"""
		update `tabCRM Deal` as deal
		set organization_logo = (
			select organization.organization_logo from `tabCRM Organization` as organization
			where organization.name = deal.organization
		)
		where deal.organization in (
			select name from `tabCRM Organization`
			where coalesce(organization_logo, '') != ''
				and organization_logo != coalesce(deal.organization_logo, '')
		)
		"""
	)
