from crm.fcrm.doctype.crm_view_settings.site_defaults import create_site_default_views


def execute():
	"""The list columns the removed default_list_data hook gave, as site-default CRM View Settings rows."""
	create_site_default_views()
