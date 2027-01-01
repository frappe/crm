import frappe

MANAGER_ROLES = ("Sales Manager", "System Manager")
# The only System Settings a Sales Manager reads or changes.
SYSTEM_DEFAULT_FIELDS = (
	"currency",
	"currency_precision",
	"number_format",
	"float_precision",
	"date_format",
	"time_format",
)


def get_system_defaults() -> dict:
	frappe.only_for(MANAGER_ROLES, True)
	settings = frappe.get_doc("System Settings")
	return {field: settings.get(field) for field in SYSTEM_DEFAULT_FIELDS}


def save_system_defaults(values: dict) -> dict:
	frappe.only_for(MANAGER_ROLES, True)
	settings = frappe.get_doc("System Settings")
	settings.update({field: values[field] for field in SYSTEM_DEFAULT_FIELDS if field in values})
	settings.save(ignore_permissions=True)
	return get_system_defaults()
