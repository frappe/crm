import frappe

from crm.api.doctype_page.export import export_doctype
from crm.api.doctype_page.settings import DoctypeSettings
from crm.form_layout.mode import Mode


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_doctype_page(doctype: str, mode: Mode | None = None) -> dict:
	"""Return a DocType's settings in one mode and what this user may change on it.

	Returns {doctype, label (translated, "Deal" for CRM Deal), module, app, app_title, standing, kind, developer_mode,
	mode, modes, can_change_fields, can_change_settings, opens_in_dialog, settings, locked, changed}, and
	in Customize {design_only, export?}, in Design {desk_only, lists, site_custom_fields}.
	mode: the one served; modes: [{mode, refusal}] for Customize then Design, refusal (why this user
	cannot open it, such as "Design mode on a standard DocType needs developer mode.") or null.
	Customize changes this site (standard doctypes, and a core one's CRM layouts only); Design changes the
	DocType itself (a custom doctype always, a standard one in developer mode: its app's code). A standard
	Single opens only in Design; without developer mode it is served read-only (every setting locked).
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
	changed: the settings a Property Setter made on this site sets (standard doctypes, Customize only).
	design_only: {property: "Edit in Design" | "Needs developer mode"} for the settings only Design changes.
	export (developer mode): {custom_fields, property_setters, layouts}, the site rows
	export_doctype_customizations writes.
	In Design settings are the DocType's own values (no Property Setter), with the DocType-only and the
	desk-only ones (default_view, force_re_route_to_default_view, is_calendar_and_gantt, show_preview_popup,
	hide_toolbar, grid_page_length, rows_threshold_for_grid_search, allow_bulk_edit) too, listed in desk_only.
	lists: the DocType's own rows: links [{link_doctype, link_fieldname, group, hidden}] (Connections),
	actions [{label, action_type, action, group, hidden}] (Buttons on a record), states [{title, color}].
	site_custom_fields: how many Custom Fields this site added, which Design leaves out.
	doctype: the DocType to describe, such as CRM Deal.
	mode: "Customize" or "Design"; leave out for Customize when it applies, else Design.
	"""
	frappe.only_for("System Manager")
	return DoctypeSettings(doctype, mode).payload


@frappe.whitelist(methods=["POST"])
def save_doctype_settings(doctype: str, values: dict, mode: Mode | None = None) -> dict:
	"""Save a DocType's settings in one mode; return the page.

	Returns the page as get_doctype_page does; in Design also written: the files the save wrote, from
	their app's repository, such as ["crm/fcrm/doctype/crm_deal/crm_deal.json"] (none on a custom doctype
	or when nothing changed). Only the settings that differ are written. A standard doctype saves through Customize Form, so its
	checks run (naming, title field, search fields...) and their message comes back as the error; a
	custom doctype saves the DocType itself. A core doctype, an unknown setting or a locked one is refused.
	Design saves the DocType itself; on a standard doctype (developer mode) Frappe writes its app JSON.
	doctype: the DocType to change, such as CRM Deal.
	values: the settings to set, {property: value}, such as {"title_field": "organization", "allow_copy": 1};
		in Design also links, actions or states: the whole list of the DocType's own rows, as
		get_doctype_page returns them (this site's rows stay).
	mode: "Customize" or "Design"; leave out for the one get_doctype_page serves. A refused mode throws its reason.
	"""
	frappe.only_for("System Manager")
	written = DoctypeSettings(doctype, mode).save(values)
	page = DoctypeSettings(doctype, mode).payload
	if page["mode"] == "Design":
		page["written"] = written
	return page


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


@frappe.whitelist(methods=["POST"])
def export_doctype_customizations(
	doctype: str, module: str, sync_on_migrate: bool = True, with_permissions: bool = False
) -> dict:
	"""Write this site's changes to a DocType into an app (developer mode, Customize).

	Returns {path, layouts}: path is the customizations file written from the app's repository, such as
	crm/fcrm/custom/contact.json (null when there were no Custom Fields, Property Setters or permissions),
	layouts the parts whose site layout went into the app's layouts.json. As desk's Export Customizations
	does, it writes the Custom Fields and Property Setters (child tables' too). Each site CRM layout
	of the DocType is then written into the module's app's layouts.json and its site row deleted, unless
	a later app still ships its own layout of that part.
	doctype: the DocType whose changes to export, such as Contact.
	module: the Module Def whose app receives them, such as FCRM.
	sync_on_migrate: whether every migrate writes them to the site again.
	with_permissions: whether to include this site's role permissions (Custom DocPerm).
	"""
	frappe.only_for("System Manager")
	return export_doctype(doctype, module, sync_on_migrate, with_permissions)
