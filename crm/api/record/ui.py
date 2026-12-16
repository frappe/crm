import frappe
from frappe import _
from frappe.core.api.file import get_max_file_size

from crm.api.record import connections, fields_layout
from crm.api.record.fields_layout import LayoutType, PanelPart
from crm.api.record.link_titles import get_record_link_titles
from crm.api.record.linking_doctypes import get_linking_doctypes as get_doctypes_linking_to
from crm.form_layout.app_layout import check_part
from crm.page_scripts import user_layout


@frappe.whitelist(methods=["POST"])
def mark_as_seen(doctype: str, name: str | int) -> None:
	"""Mark a record as seen and viewed by the current user.

	doctype: the record's DocType.
	name: the record's name.
	"""
	doc = frappe.get_doc(doctype, name)
	doc.check_permission("read")
	doc.add_seen()
	doc.add_viewed()


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_link_titles(doctype: str, name: str | int) -> dict[str, str]:
	"""Return the titles of the records that a record's Link fields point to.

	Dynamic Link fields count too. Keys are "<doctype>::<name>", as in Frappe's _link_titles.
	Only linked doctypes with "Show Title in Link Fields" on are included, and only when
	the title is set.
	doctype: the record's DocType.
	name: the record's name.
	"""
	doc = frappe.get_doc(doctype, name)
	doc.check_permission("read")
	# as Frappe's form load does: a field the user cannot read sends no title
	doc.apply_fieldlevel_read_permissions()
	return get_record_link_titles(doc)


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_connection_count(doctype: str, name: str | int, linking_doctype: str) -> int:
	"""Return how many records of one doctype link to a record, uncapped.

	doctype: the record's DocType.
	name: the record's name.
	linking_doctype: the DocType whose linked records to count, as in crm.api.record.get_connections.
	"""
	frappe.get_doc(doctype, name).check_permission("read")
	return connections.get_connection_count(doctype, name, linking_doctype)


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_linking_doctypes(doctype: str, name: str | int) -> list[dict]:
	"""Return the doctypes whose new records the user can link to a record.

	doctype: the record's DocType.
	name: the record's name.

	Each entry has `doctype` and `fieldname`, the link; a Dynamic Link adds `doctype_fieldname`,
	and a link in a child table row adds `table_fieldname`, the table.
	"""
	frappe.get_doc(doctype, name).check_permission("read")
	return get_doctypes_linking_to(doctype)


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_my_page_layout(doctype: str) -> dict:
	"""Return your own layout of a doctype's record page, or {} when you have none.

	Returns the layout keys a page script takes, only those you set: {order: {tabs, panelSections,
	quickActions: [names]}, tabs: {name: {hidden, label, icon}}, panelSections: {name: {hidden,
	collapsed, sticky}}, quickActions: {name: {hidden, label, icon}}}. It applies on top of the team
	layout (the site's page scripts), for you only. get_script_context lists the names; panelSections
	name "fields" is the block of the Side Panel layout's field sections.
	doctype: the doctype whose record page it is, such as CRM Deal.
	"""
	check_page_doctype(doctype)
	return user_layout.get_layout(doctype)


@frappe.whitelist(methods=["POST"])
def save_my_page_layout(doctype: str, layout: dict) -> dict:
	"""Save your own layout of a doctype's record page; return it as kept.

	Replaces your whole layout: send every key you keep. Only you see it. A list's order puts its
	names first; hidden: false shows an item the team hid or that is off by default, unless a script
	hides it with a condition. label (60 characters at most) and icon (a lucide name, such as
	lucide-mail) rename a tab or quick action for you; leave them out to keep the team's. Team
	layouts are save_script's (System Manager); this one needs read on the doctype only. An empty
	layout removes yours.
	doctype: the doctype whose record page it is, such as CRM Deal.
	layout: {order, tabs, panelSections, quickActions} as get_my_page_layout returns it.
	"""
	check_page_doctype(doctype)
	return user_layout.save_layout(doctype, layout)


@frappe.whitelist(methods=["POST"])
def reset_my_page_layout(doctype: str) -> dict:
	"""Remove your own layout of a doctype's record page; return the removed one.

	The page shows the team layout again, with the team's tab and quick action names and icons.
	Save the returned layout to undo.
	doctype: the doctype whose record page it is, such as CRM Deal.
	"""
	check_page_doctype(doctype)
	return user_layout.reset_layout(doctype)


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_fields_layout(doctype: str, type: LayoutType, parent_doctype: str | None = None) -> list[dict]:
	"""Return a doctype's fields layout as tabs of sections, columns and fields.

	Each tab has name and sections; each section has columns, and each column has fields with
	the DocField's own keys. A field the user may only read comes with read_only, and one the
	user may not read with hidden. A field whose value the server masks for the user (DocField
	mask) comes with masked and read_only, and its value arrives as a placeholder such as
	XXXXXXXX. With no saved layout the doctype's default one is used. Needs read on the doctype,
	or on parent_doctype for a child table.
	doctype: the DocType whose layout to return.
	type: "Quick Entry", "Side Panel", "Data Fields", "Grid Row", "Required Fields" or "Inbox Panel" (CRM Lead
		and CRM Deal; until saved, the Side Panel's field sections).
	parent_doctype: the parent DocType when doctype is a child table, for its permissions.
	"""
	check_part(doctype, type)
	check_layout_readable(doctype, parent_doctype)
	return fields_layout.get_fields_layout(doctype, type, parent_doctype)


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_sidepanel_sections(doctype: str, part: PanelPart = "Side Panel") -> list[dict]:
	"""Return the sections of a doctype's Side Panel layout, with their fields.

	Each section has name, label and columns; each column has fields with the DocField's own
	keys, read_only or hidden set by the user's permission levels, and masked with read_only on
	a field whose value the server masks for the user. Needs read on the doctype.
	An Inbox Panel also returns its built-in blocks in their places among the sections, as
	{name, label, block: true, hidden} with no columns: sla, contacts_section (CRM Deal) or person
	(CRM Lead), tasks and other_deals (CRM Deal). A hidden block is returned with hidden: true, as a hidden
	section is; a block the layout does not place is in its default place (SLA and Contacts or Person on top,
	Tasks and Other deals at the bottom).
	doctype: the DocType whose side panel to return.
	part: "Side Panel" (the record page's) or "Inbox Panel" (the Inbox's details panel of a CRM Lead or
		CRM Deal: its own layout once saved, else the Side Panel's field sections).
	"""
	check_part(doctype, part)
	check_layout_readable(doctype)
	return fields_layout.get_sidepanel_sections(doctype, part)


@frappe.whitelist(methods=["POST"])
def save_fields_layout(doctype: str, type: LayoutType, layout: list[dict]) -> list[dict]:
	"""Save a doctype's fields layout of one type, for every user; return it as saved.

	Needs write on CRM Fields Layout.
	doctype: the DocType whose layout to save.
	type: "Quick Entry", "Side Panel", "Data Fields", "Grid Row", "Required Fields" or "Inbox Panel" (CRM Lead
		and CRM Deal).
	layout: the tabs, each with name and sections, as get_fields_layout returns them, with
	fieldnames in place of fields; a Side Panel or Inbox Panel layout is its list of sections.
	"""
	return fields_layout.save_fields_layout(doctype, type, layout)


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_file_uploader_defaults(doctype: str) -> dict:
	"""Return the upload limits for files attached to a doctype's records.

	Returns {allowed_file_types, max_file_size, max_number_of_files, make_attachments_public}:
	the System Settings file types (text; empty for any), the size limit in bytes, and the
	doctype's max_attachments (0 for no limit) and make_attachments_public.
	doctype: the DocType the files are attached to.
	"""
	meta = frappe.get_meta(doctype)
	return {
		"allowed_file_types": frappe.get_system_settings("allowed_file_extensions"),
		"max_file_size": get_max_file_size(),
		"max_number_of_files": meta.get("max_attachments"),
		"make_attachments_public": bool(meta.get("make_attachments_public")),
	}


def check_layout_readable(doctype: str, parent_doctype: str | None = None):
	"""A layout is for users who can read its doctype; a child table's, its parent."""
	if not frappe.has_permission(doctype, "read", parent_doctype=parent_doctype):
		frappe.throw(_("You cannot read {0}").format(_(doctype)), frappe.PermissionError)


def check_page_doctype(doctype: str):
	# crm.api imports this module, and page_scripts.context imports crm.api
	from crm.page_scripts import context

	context.check_page_doctype(doctype)
	if not frappe.has_permission(doctype, "read"):
		frappe.throw(_("You cannot read {0}").format(_(doctype)), frappe.PermissionError)
