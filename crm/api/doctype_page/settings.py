"""A DocType's settings as the DocType page shows and changes them."""

import frappe
from frappe import _
from frappe.custom.doctype.customize_form.customize_form import doctype_properties
from frappe.utils import cint

from crm.form_layout.fields import can_change_fields, crm_label, get_doctype_standing
from crm.page_scripts.context import get_doctype_views

# Customize Form's doctype properties the page offers; one this Frappe does not have is left out.
# Left out on purpose: istable (the kind, read-only) and the eight desk-only ones (default_view,
# force_re_route_to_default_view, is_calendar_and_gantt, show_preview_popup, hide_toolbar,
# grid_page_length, rows_threshold_for_grid_search, allow_bulk_edit). editable_grid stays: CRM's
# table field reads it (cells edit in place, else in the row dialog).
CUSTOMIZE_KEYS = tuple(
	key
	for key in (
		"naming_rule",
		"autoname",
		"title_field",
		"image_field",
		"search_fields",
		"sort_field",
		"sort_order",
		"show_title_field_in_link",
		"show_image_in_link",
		"link_display_mode",
		"show_name_in_global_search",
		"translated_doctype",
		"quick_entry",
		"allow_copy",
		"editable_grid",
		"allow_auto_repeat",
		"queue_in_background",
		"track_changes",
		"track_views",
		"max_attachments",
		"make_attachments_public",
		"force_private_attachments",
		"protect_attached_files",
		"enable_upload_first_workflow",
		"allow_import",
		"email_append_to",
		"subject_field",
		"sender_field",
		"default_print_format",
		"default_email_template",
	)
	if key in doctype_properties
)
# only a DocType save sets these: the app's code for a standard doctype
DOCTYPE_ONLY_KEYS = ("allow_rename", "track_seen", "description")
SETTINGS_KEYS = (*CUSTOMIZE_KEYS, *DOCTYPE_ONLY_KEYS)
NUMBER_TYPES = ("Check", "Int")


class DoctypeSettings:
	"""One DocType's settings: what they are, which this site may change, and their saves."""

	def __init__(self, doctype: str):
		if not frappe.db.exists("DocType", doctype):
			frappe.throw(_("DocType {0} not found").format(doctype), frappe.DoesNotExistError)
		self.doctype = doctype
		self.meta = frappe.get_meta(doctype)
		self.standing = get_doctype_standing(doctype)

	@property
	def payload(self) -> dict:
		app = frappe.db.get_value("Module Def", self.meta.module, "app_name")
		return {
			"doctype": self.doctype,
			"label": _(crm_label(self.doctype)),
			"module": self.meta.module,
			"app": app,
			"app_title": get_app_title(app),
			"standing": self.standing,
			"kind": self.kind,
			"developer_mode": bool(frappe.conf.developer_mode),
			"can_change_fields": can_change_fields(self.doctype),
			"can_change_settings": not self.refusal,
			"opens_in_dialog": get_doctype_views(self.doctype).get("record") == "dialog",
			"settings": self.values,
			"locked": self.locked,
			"changed": self.changed,
		}

	@property
	def kind(self) -> str:
		for kind, flag in (
			("virtual", "is_virtual"),
			("single", "issingle"),
			("child", "istable"),
			("tree", "is_tree"),
			("submittable", "is_submittable"),
		):
			if self.meta.get(flag):
				return kind
		return "regular"

	@property
	def refusal(self) -> str:
		"""Frappe's reason no setting can change here, or ""."""
		if self.standing == "core":
			return _("Core DocTypes cannot be customized.")
		if self.standing == "standard" and self.meta.issingle:
			return _("Single DocTypes cannot be customized.")
		return ""

	@property
	def values(self) -> dict:
		return {key: get_value(key, self.meta.get(key)) for key in SETTINGS_KEYS}

	@property
	def locked(self) -> dict:
		if self.refusal:
			return dict.fromkeys(SETTINGS_KEYS, self.refusal)
		if self.standing == "standard":
			return dict.fromkeys(DOCTYPE_ONLY_KEYS, _("Changes only in the app's code"))
		return {}

	@property
	def changed(self) -> list[str]:
		"""The settings a Property Setter made on this site sets; an app's own setters are defaults."""
		if self.standing != "standard":
			return []
		filters = {**self.get_setter_filters(), "property": ["in", CUSTOMIZE_KEYS]}
		return sorted(set(frappe.get_list("Property Setter", filters=filters, pluck="property")))

	def save(self, values: dict):
		"""Write the settings in `values` that differ: through Customize Form, or on a custom DocType."""
		self.check_can_change(values)
		current = self.values
		changes = {key: get_value(key, value) for key, value in values.items()}
		changes = {key: value for key, value in changes.items() if value != current[key]}
		if not changes:
			return
		if self.standing == "custom":
			doc = frappe.get_doc("DocType", self.doctype)
			doc.update(changes)
			doc.save()
			return
		form = frappe.get_doc("Customize Form")
		form.doc_type = self.doctype
		form.fetch_to_customize()
		form.update(changes)
		form.hide_success = True
		form.save_customization()

	def reset(self, setting: str):
		"""Delete this site's Property Setter of a standard doctype's setting, so the app's value shows."""
		self.check_can_change({setting: None})
		if self.standing != "standard":
			frappe.throw(_("Only a standard DocType's settings have a default to reset to."))
		filters = {**self.get_setter_filters(), "property": setting}
		for name in frappe.get_list("Property Setter", filters=filters, pluck="name"):
			frappe.delete_doc("Property Setter", name)
		frappe.clear_cache(doctype=self.doctype)

	def check_can_change(self, values: dict):
		if self.refusal:
			frappe.throw(self.refusal, frappe.PermissionError)
		if unknown := sorted(set(values) - set(SETTINGS_KEYS)):
			frappe.throw(_("{0} is not a DocType setting").format(", ".join(unknown)))
		locked = self.locked
		for key in values:
			if key in locked:
				frappe.throw(_("{0}: {1}").format(key, locked[key]), frappe.PermissionError)

	def get_setter_filters(self) -> dict:
		return {"doc_type": self.doctype, "doctype_or_field": "DocType", "is_system_generated": 0}


def get_value(key: str, value):
	"""A check or a number as an int, anything else as text: "" when not set."""
	if frappe.get_meta("DocType").get_field(key).fieldtype in NUMBER_TYPES:
		return cint(value)
	return value or ""


def get_app_title(app: str | None) -> str:
	titles = frappe.get_hooks("app_title", app_name=app) if app else []
	return titles[0] if titles else (app or "")
