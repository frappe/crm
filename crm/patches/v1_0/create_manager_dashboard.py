from crm.fcrm.doctype.crm_dashboard.crm_dashboard import create_default_manager_dashboard


def execute():
	"""The dashboard read no longer creates the default dashboard, so sites without one get it here."""
	create_default_manager_dashboard()
