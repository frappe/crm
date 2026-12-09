from crm.fcrm.doctype.erpnext_crm_settings.erpnext_crm_settings import CREATE_QUOTATION_ROW


def execute():
	CREATE_QUOTATION_ROW.sync(create=False)
