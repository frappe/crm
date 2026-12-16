"""Export customizations: a site's changes to a DocType written into an app, as desk's Customize Form does,
plus the site's CRM layouts of the DocType written into the app's layouts.json."""

import os

import frappe
from frappe import _
from frappe.modules.utils import export_customizations

from crm.form_layout.app_layout import get_app_layout, write_app_layout
from crm.form_layout.mode import get_mode_refusal
from crm.form_layout.site_layout import delete_site_layout, get_site_layouts


def get_export_counts(doctype: str) -> dict:
	"""What Export writes: `{custom_fields, property_setters, layouts}` counts of this site's rows."""
	return {
		"custom_fields": frappe.db.count("Custom Field", {"dt": doctype}),
		"property_setters": frappe.db.count("Property Setter", {"doc_type": doctype}),
		"layouts": len(get_site_layouts(doctype)),
	}


def export_doctype(doctype: str, module: str, sync_on_migrate: bool, with_permissions: bool) -> dict:
	"""Write the site's Custom Fields, Property Setters (and permissions) into the module's app, then each
	site CRM layout of the doctype into that app's layouts.json; a layout the file now draws drops its row."""
	check_can_export(doctype, module)
	app = frappe.db.get_value("Module Def", module, "app_name")
	muted, frappe.flags.mute_messages = frappe.flags.mute_messages, True
	try:
		path = export_customizations(module, doctype, sync_on_migrate, with_permissions)
	finally:
		frappe.flags.mute_messages = muted
	layouts = []
	for _doctype, part, layout in get_site_layouts(doctype):
		write_app_layout(doctype, part, layout, app)
		layouts.append(part)
		# an app later in layer order may still ship its own; then the site keeps its row
		if get_app_layout(doctype, part) == layout:
			delete_site_layout(doctype, part)
	return {"path": get_repo_path(app, path) if path else None, "layouts": layouts}


def check_can_export(doctype: str, module: str):
	if not frappe.conf.developer_mode:
		frappe.throw(_("Turn on developer mode to export customizations."), frappe.PermissionError)
	if refusal := get_mode_refusal(doctype, "Customize"):
		frappe.throw(refusal, frappe.PermissionError)
	app, custom = frappe.db.get_value("Module Def", module, ["app_name", "custom"]) or (None, None)
	if not app:
		frappe.throw(_("Module {0} not found").format(module), frappe.DoesNotExistError)
	if custom:
		frappe.throw(_("{0} is a custom module: it has no app to export into.").format(module))


def get_repo_path(app: str, path: str) -> str:
	"""`path` from the app's repository, such as crm/fcrm/custom/contact.json."""
	return os.path.relpath(path, os.path.dirname(frappe.get_app_path(app)))
