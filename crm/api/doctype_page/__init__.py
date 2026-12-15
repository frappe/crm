import frappe

from crm.api.doctype_page.settings import DoctypeSettings


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_doctype_page(doctype: str) -> dict:
	"""Return a DocType's settings and what this site may change on it.

	Returns {doctype, label (translated, "Deal" for CRM Deal), module, app, app_title, standing, kind, developer_mode,
	can_change_fields, can_change_settings, opens_in_dialog, settings, locked, changed}.
	standing: "core" (Frappe's own, such as User: Customize Form refuses it), "custom" (made on this
	site: saves change the DocType itself) or "standard" (an app's: saves go through Customize Form).
	kind: "virtual", "single", "child", "tree", "submittable" or "regular".
	settings: {property: value} for naming_rule, autoname, allow_rename, title_field, image_field,
	search_fields, sort_field, sort_order, show_title_field_in_link, show_image_in_link,
	link_display_mode, show_name_in_global_search, translated_doctype, quick_entry, allow_copy, editable_grid,
	allow_auto_repeat, queue_in_background, track_changes, track_views, track_seen, max_attachments,
	make_attachments_public, force_private_attachments, protect_attached_files,
	enable_upload_first_workflow, allow_import, email_append_to, subject_field, sender_field,
	default_print_format, default_email_template and description; checks and numbers as 0/1 ints,
	the rest as text ("" when not set).
	locked: {property: one-line reason} for the settings this site cannot change, such as
	allow_rename on a standard doctype ("Changes only in the app's code") or every one on a core doctype.
	changed: the settings a Property Setter made on this site sets (standard doctypes only).
	doctype: the DocType to describe, such as CRM Deal.
	"""
	frappe.only_for("System Manager")
	return DoctypeSettings(doctype).payload


@frappe.whitelist(methods=["POST"])
def save_doctype_settings(doctype: str, values: dict) -> dict:
	"""Save a DocType's settings for the whole site; return the page.

	Returns the page as get_doctype_page does. Only the settings that differ are written. A standard doctype saves through Customize Form, so its
	checks run (naming, title field, search fields...) and their message comes back as the error; a
	custom doctype saves the DocType itself. A core doctype, an unknown setting or a locked one is refused.
	doctype: the DocType to change, such as CRM Deal.
	values: the settings to set, {property: value}, such as {"title_field": "organization", "allow_copy": 1}.
	"""
	frappe.only_for("System Manager")
	DoctypeSettings(doctype).save(values)
	return DoctypeSettings(doctype).payload


@frappe.whitelist(methods=["POST"])
def reset_doctype_setting(doctype: str, property: str) -> dict:
	"""Put a standard DocType's setting back to the app's value; return the page.

	Deletes the Property Setter this site made for it (an app's own setters stay) and returns the page as
	get_doctype_page does. Refused on a custom or core doctype and for a locked setting.
	doctype: the standard DocType, such as CRM Deal.
	property: the setting to reset, one of get_doctype_page's changed, such as title_field.
	"""
	frappe.only_for("System Manager")
	DoctypeSettings(doctype).reset(property)
	return DoctypeSettings(doctype).payload
