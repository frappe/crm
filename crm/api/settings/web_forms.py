# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

"""CRM web forms on top of Frappe's `Web Form` doctype.

Frappe stores, validates and accepts the submissions; this module only:
  1. curates which target fields a CRM form may collect,
  2. reads and writes the CRM's Web Form records for `crm.api.settings`,
  3. re-applies CRM-specific enrichment (source, organization, primary contact)
     on submission, which the framework's generic insert does not do.
"""

import json
import re

import frappe
from frappe import _
from frappe.utils import escape_html, get_url
from frappe.utils.html_utils import sanitize_html
from frappe.utils.telemetry import capture

from crm.fcrm.doctype.crm_lead.crm_lead import get_default_lead_status
from crm.utils.form_conditions import is_plain_condition

ALLOWED_DOCTYPES = ("CRM Lead", "CRM Deal")
PERSON_FIELDS = ("first_name", "last_name", "email", "mobile_no")
# what `create_contact` and `create_organization` read from a submission
SUBMITTED_DETAIL_FIELDS = (
	*PERSON_FIELDS,
	"salutation",
	"gender",
	"organization",
	"organization_name",
	"website",
	"territory",
	"industry",
	"annual_revenue",
	"no_of_employees",
)
FORM_SOURCE = "Web Form"
FORM_MODULE = "FCRM"


def ensure_form_source() -> str:
	"""Return the 'Web Form' CRM Lead Source, creating it once if needed."""
	if not frappe.db.exists("CRM Lead Source", FORM_SOURCE):
		frappe.get_doc({"doctype": "CRM Lead Source", "source_name": FORM_SOURCE}).insert(
			ignore_permissions=True
		)
	return FORM_SOURCE


# Fieldtypes a form can render/collect. A `Link` renders as a server-populated,
# pick-only dropdown (see crm_form.py); a published form only for doctypes guests may
# select (see assert_guest_selectable_links). Excludes types needing a live widget or
# file upload (Dynamic Link, Table, Attach, …).
SUPPORTED_FIELDTYPES = (
	"Data",
	"Small Text",
	"Text",
	"Long Text",
	"Text Editor",
	"HTML Editor",
	"Markdown Editor",
	"Select",
	"Link",
	"Int",
	"Float",
	"Currency",
	"Percent",
	"Check",
	"Date",
	"Datetime",
	"Time",
	"Phone",
	"Color",
)

# Never expose these as mappable fields even if their type is supported.
DENIED_FIELDNAMES = (
	"naming_series",
	# a mandatory Link the system sets — seeded as a hidden field with a default, not
	# offered in the picker.
	"status",
	"lead_name",
	"converted",
	"sla_status",
	"response_by",
	"first_response_time",
	"first_responded_on",
	"facebook_form_id",
	"facebook_lead_id",
)

LAYOUT_BREAKS = ("Section Break", "Column Break")
CONDITION_KEYS = ("depends_on", "mandatory_depends_on", "read_only_depends_on")
FIELD_NAME = re.compile(r"[a-z0-9_]+")
FORM_TEXT_KEYS = ("title", "introduction_text", "button_label", "success_message")
FIELD_TEXT_KEYS = ("label", "placeholder", "description")
HTML_TAG = re.compile(r"<[a-z/!?]", re.IGNORECASE)

# Starting layout of a brand-new form, per target doctype: labelled sections,
# each a list of columns, each column a list of fieldnames. A sensible
# contact-capture starting point the author can then edit.
SEED_LAYOUT = {
	"CRM Lead": [
		{
			"label": "Personal Details",
			"columns": [["first_name", "email"], ["last_name", "phone"]],
		},
	],
	"CRM Deal": [
		{
			"label": "Personal Details",
			"columns": [["first_name", "email"], ["last_name", "phone"]],
		},
		{
			"label": "Organization Details",
			"columns": [["organization_name"]],
		},
	],
}


def _seeded_visible_fieldnames(document_type: str) -> set:
	names = set()
	for section in SEED_LAYOUT.get(document_type, []):
		for col in section["columns"]:
			names.update(col)
	return names


def guest_can_select(doctype: str) -> bool:
	"""Whether Guest may reference `doctype` in a Link field. Gates on `select` (never
	`read`) — Frappe's minimal tier that lists record names without exposing full
	documents — so a doctype is linkable only when Guest select is deliberately granted."""
	return bool(doctype) and frappe.has_permission(doctype, ptype="select", user="Guest")


def _link_target_doctypes() -> set:
	"""Doctypes reachable via a Link field on any form-mappable target — the only
	doctypes `grant_guest_link_access` is allowed to touch, so the endpoint can't be
	used to open Guest select on an arbitrary doctype."""
	targets = set()
	for document_type in ALLOWED_DOCTYPES:
		for df in frappe.get_meta(document_type).fields:
			if df.fieldtype == "Link" and df.options:
				targets.add(df.options)
	return targets


def _mappable_fields(document_type: str) -> list[dict]:
	"""Fields of a target DocType a form may collect (shared by the picker and by
	the brand-new-form seeding)."""
	meta = frappe.get_meta(document_type)
	fields = []
	for df in meta.fields:
		if df.fieldtype not in SUPPORTED_FIELDTYPES:
			continue
		if not df.fieldname or df.fieldname in DENIED_FIELDNAMES:
			continue
		if df.hidden or df.read_only:
			continue
		# a Link is offered even when guests can't select the target yet; the builder
		# warns and offers a one-click grant (see grant_guest_link_access).
		fields.append(
			{
				"fieldname": df.fieldname,
				"label": df.label or df.fieldname,
				"fieldtype": df.fieldtype,
				"options": df.options,
				"reqd": df.reqd,
				"default": df.default,
				"guest_can_select": guest_can_select(df.options) if df.fieldtype == "Link" else None,
			}
		)
	return fields


def _default_status(document_type: str) -> str | None:
	"""The status a new Lead/Deal defaults to — mirrors the doctype controllers so
	the hidden 'Status' field is pre-filled with the value the CRM would use."""
	if document_type == "CRM Lead":
		return get_default_lead_status()
	if name := frappe.db.exists("CRM Deal Status", {"name": "Qualification", "type": "Open"}):
		return name
	rows = frappe.get_all("CRM Deal Status", {"type": "Open"}, pluck="name", order_by="position asc")
	return rows[0] if rows else None


def _seed_visible_fields(document_type: str) -> list[dict]:
	"""Web-form rows for a new form's visible layout: the curated contact set,
	arranged into labelled sections and columns (with Section/Column breaks)."""
	catalog = {f["fieldname"]: f for f in _mappable_fields(document_type)}

	def _break(fieldtype, i, label=""):
		prefix = "section_break" if fieldtype == "Section Break" else "column_break"
		return {
			"fieldname": f"{prefix}_seed{i}",
			"label": label,
			"fieldtype": fieldtype,
			"options": "",
			"reqd": 0,
			"placeholder": "",
			"field_description": "",
		}

	rows = []
	n = 0
	for section in SEED_LAYOUT.get(document_type, []):
		n += 1
		rows.append(_break("Section Break", n, section.get("label") or ""))
		for ci, col in enumerate(section["columns"]):
			if ci > 0:
				n += 1
				rows.append(_break("Column Break", n))
			for fn in col:
				f = catalog.get(fn)
				if not f:
					continue
				rows.append(
					{
						"fieldname": f["fieldname"],
						"label": f["label"],
						"fieldtype": f["fieldtype"],
						"options": f["options"],
						"reqd": 1 if f["reqd"] else 0,
						"placeholder": "",
						"field_description": "",
					}
				)
	return rows


def _seed_hidden_fields(document_type: str) -> list[dict]:
	"""Mandatory fields a public visitor should not fill (e.g. Status, a Link the
	system sets). Seeded into the hidden section with a sensible default so the
	author sees them and can override the value applied on submission."""
	meta = frappe.get_meta(document_type)
	visible = _seeded_visible_fieldnames(document_type)
	hidden = []
	for df in meta.fields:
		if not df.reqd or df.fieldname in visible:
			continue
		if df.fieldtype in SUPPORTED_FIELDTYPES and df.fieldname not in DENIED_FIELDNAMES:
			continue  # a fillable mandatory field belongs in the visible layout
		default = _default_status(document_type) if df.fieldname == "status" else (df.default or "")
		hidden.append(
			{
				"fieldname": df.fieldname,
				"label": df.label or df.fieldname,
				"fieldtype": df.fieldtype,
				"options": df.options or "",
				"default": default,
			}
		)
	return hidden


def check_manager(form_name: str | None = None, booking_editors: bool = False):
	"""CRM forms are managed by CRM managers, not Website Managers. Gate here and
	then write the Web Form with ignore_permissions (the role mismatch, in code).

	A booking page's own form can also be edited by whoever can edit that page
	(`form_name`), and the builder's lookups are open to them (`booking_editors`)."""
	roles = set(frappe.get_roles())
	if roles & {"System Manager", "Sales Manager"}:
		return
	if form_name:
		from crm.fcrm.doctype.crm_booking_page.crm_booking_page import is_own_form

		page = frappe.db.get_value("CRM Booking Page", {"web_form": form_name})
		if (
			page
			and is_own_form(form_name, page)
			and frappe.has_permission("CRM Booking Page", "write", doc=page)
		):
			return
	elif booking_editors and frappe.has_permission("CRM Booking Page", "write"):
		return
	frappe.throw(_("Not permitted"), frappe.PermissionError)


def booking_page_forms() -> list[str]:
	"""Forms owned by booking pages, which are edited there rather than in Forms."""
	return frappe.get_all("CRM Booking Page", filters={"web_form": ["is", "set"]}, pluck="web_form")


def check_document_type(document_type: str):
	if document_type not in ALLOWED_DOCTYPES:
		frappe.throw(_("Forms can only map to: {0}").format(", ".join(ALLOWED_DOCTYPES)))


def get_mappable_fields(document_type: str) -> list[dict]:
	check_document_type(document_type)
	return _mappable_fields(document_type)


def get_hidden_seed(document_type: str) -> list[dict]:
	check_document_type(document_type)
	return _seed_hidden_fields(document_type)


def grant_guest_select(doctype: str) -> dict:
	"""Grant Guest `select` on `doctype`, so a public Link dropdown can list its records.
	Only for doctypes that are Link targets on a CRM form; stored as a Custom DocPerm."""
	if doctype not in _link_target_doctypes():
		frappe.throw(_("{0} isn't a linkable field on a CRM form.").format(doctype))

	if not guest_can_select(doctype):
		from frappe.permissions import add_permission

		# a Sales Manager may run the builder but can't normally write Custom DocPerm; do
		# this narrow, doctype-scoped grant with permission checks off (as this module
		# already does to write the Web Form).
		had_flag = frappe.flags.ignore_permissions
		frappe.flags.ignore_permissions = True
		try:
			perm_name = frappe.db.get_value(
				"Custom DocPerm",
				{"parent": doctype, "role": "Guest", "permlevel": 0, "if_owner": 0},
			)
			if not perm_name:
				add_permission(doctype, "Guest", 0, ptype="select")
				perm_name = frappe.db.get_value(
					"Custom DocPerm",
					{"parent": doctype, "role": "Guest", "permlevel": 0, "if_owner": 0},
				)
			# add_permission defaults the row to read/export; a public Link only lists
			# names, so trim the Guest row to `select` alone.
			perm = frappe.get_doc("Custom DocPerm", perm_name)
			perm.update(
				{
					"select": 1,
					"read": 0,
					"write": 0,
					"create": 0,
					"delete": 0,
					"submit": 0,
					"cancel": 0,
					"amend": 0,
					"report": 0,
					"export": 0,
					"import": 0,
					"print": 0,
					"email": 0,
					"share": 0,
				}
			)
			perm.save(ignore_permissions=True)
		finally:
			frappe.flags.ignore_permissions = had_flag
		frappe.clear_cache(doctype=doctype)

	return {"doctype": doctype, "guest_can_select": guest_can_select(doctype)}


def form_config(doc) -> dict:
	"""The builder's shape of a CRM form, read from the native Web Form record."""
	return {
		"name": doc.name,
		"title": doc.title,
		"route": doc.route,
		"document_type": doc.doc_type,
		"published": doc.crm_published,
		"submit_button_label": doc.button_label or _("Submit"),
		"description": doc.introduction_text or "",
		"success_message": doc.success_message or "",
		"redirect_url": doc.success_url or "",
		"allowed_embedding_domains": doc.allowed_embedding_domains or "",
		"fields": [
			{
				"fieldname": f.fieldname,
				"label": f.label,
				"fieldtype": f.fieldtype,
				"options": f.options,
				"reqd": f.reqd,
				"placeholder": f.placeholder,
				"field_description": f.description,
				"depends_on": f.depends_on or "",
				"mandatory_depends_on": f.mandatory_depends_on or "",
				"read_only_depends_on": f.read_only_depends_on or "",
			}
			for f in doc.web_form_fields
		],
		"hidden_fields": _load_hidden_fields(doc),
	}


def _load_hidden_fields(doc) -> list[dict]:
	try:
		return json.loads(doc.get("crm_hidden_defaults") or "[]")
	except Exception:
		return []


def _assert_hidden_defaults_set(hidden: list[dict]):
	"""Publishing requires every hidden required field to carry a default — a blank
	one would break record creation on submission. Drafts may save without them."""
	missing = [
		h.get("label") or h.get("fieldname") for h in hidden if not str(h.get("default") or "").strip()
	]
	if missing:
		frappe.throw(_("Set a default value before publishing for: {0}").format(", ".join(missing)))


def assert_guest_selectable_links(fields: list) -> None:
	"""Published forms accept Link fields only for doctypes guests may select."""
	blocked = [
		f.label or f.fieldname for f in fields if f.fieldtype == "Link" and not guest_can_select(f.options)
	]
	if blocked:
		frappe.throw(
			_("Published forms accept Link fields only for records guests may select. Remove: {0}").format(
				", ".join(blocked)
			)
		)


def _validated_visible_fields(document_type: str, fields: list[dict]) -> list[dict]:
	"""Re-apply the catalog the picker filters by: `accept()` lets a public visitor
	write anything listed in `web_form_fields`."""
	meta = frappe.get_meta(document_type)
	catalog = {f["fieldname"]: f for f in _mappable_fields(document_type)}
	rows = []
	for f in fields:
		fieldname = f.get("fieldname")
		if f.get("fieldtype") in LAYOUT_BREAKS:
			# a break carries no data, but `accept()` still writes any row naming a field
			if meta.has_field(fieldname):
				frappe.throw(_("{0} can't be used as a layout break").format(fieldname))
			rows.append(f)
			continue
		allowed = catalog.get(fieldname)
		if not allowed:
			frappe.throw(_("{0} can't be collected by a form").format(fieldname or _("Unnamed field")))
		rows.append({**f, "fieldtype": allowed["fieldtype"], "options": allowed["options"]})
	return rows


def _validated_hidden_fields(document_type: str, hidden: list[dict]) -> list[dict]:
	"""Same gate for the hidden section: `_apply_hidden_defaults` writes these onto
	every submission."""
	catalog = {h["fieldname"]: h for h in _seed_hidden_fields(document_type)}
	rows = []
	for h in hidden:
		fieldname = h.get("fieldname")
		allowed = catalog.get(fieldname)
		if not allowed:
			frappe.throw(_("{0} can't be set as a hidden field").format(fieldname or _("Unnamed field")))
		rows.append({**h, "fieldtype": allowed["fieldtype"], "options": allowed["options"]})
	return rows


def save_form(name: str | None, form: dict) -> dict:
	"""Create or update a CRM form. A booking page's own form keeps the page's settings."""
	if name and frappe.db.exists("CRM Booking Page", {"web_form": name}):
		if not set(frappe.get_roles()) & {"System Manager", "Sales Manager"}:
			form = _booking_form_edit(name, form)
		_always_ask_email(form)
	return save_crm_form(name, form)


def set_published(name: str, published: bool):
	doc = get_crm_form(name)
	if published:
		_assert_hidden_defaults_set(_load_hidden_fields(doc))
		assert_guest_selectable_links(doc.web_form_fields)
	doc.crm_published = 1 if published else 0
	doc.published = doc.crm_published  # mirror onto the native flag (see save_crm_form)
	doc.save(ignore_permissions=True)


def _booking_form_edit(name: str, form: dict) -> dict:
	"""A booking page's host edits only the questions on its form. Publishing, the
	route, the redirect and the target doctype stay as the page set them."""
	saved = get_crm_form(name)
	return {
		**form,
		"published": saved.crm_published,
		"route": saved.route,
		"document_type": saved.doc_type,
		"redirect_url": saved.success_url,
		"allowed_embedding_domains": saved.allowed_embedding_domains,
	}


def _always_ask_email(form: dict):
	"""Every booking needs the guest's email, so a booking form always asks for it:
	required, and never hidden or locked by a condition."""
	fields = form.get("fields")
	if fields is None:
		return
	email = next((f for f in fields if f.get("fieldname") == "email"), None)
	if not email:
		frappe.throw(_("A booking form must ask for an email"))
	email.update({"reqd": 1, "depends_on": "", "mandatory_depends_on": "", "read_only_depends_on": ""})


def save_crm_form(name: str | None, form: dict) -> dict:
	check_document_type(form.get("document_type"))

	doc = get_crm_form(name) if name else frappe.new_doc("Web Form")

	doc.title = form.get("title")
	doc.route = form.get("route")
	doc.doc_type = form.get("document_type")
	doc.introduction_text = form.get("description")
	doc.button_label = form.get("submit_button_label") or "Submit"
	doc.success_message = form.get("success_message")
	# redirect visitors here after a successful submission (native Web Form field);
	# blank falls back to showing the success message
	doc.success_url = form.get("redirect_url") or ""
	doc.allowed_embedding_domains = form.get("allowed_embedding_domains")
	# `crm_published` drives the CRM's own branded page at /crm-form/<route>; mirror
	# it onto the native `published` so the Desk Web Form view shows the right state.
	# (This also makes Frappe serve its generic form at /<route> — an additional,
	# unbranded public URL alongside /crm-form/<route>.)
	doc.crm_published = 1 if form.get("published") else 0
	doc.published = doc.crm_published
	# CRM forms are public, single-purpose lead/deal capture
	doc.login_required = 0
	# else whoever created a lead or deal could read all of it through the form
	doc.apply_document_permissions = 1
	doc.allow_multiple = 1
	doc.is_standard = 0
	doc.module = FORM_MODULE

	# brand-new form → seed a starting contact-capture layout (only on create)
	fields = form.get("fields")
	if not name and not fields:
		fields = _seed_visible_fields(form["document_type"])

	# only rewrite the layout when fields were actually sent — an update that omits
	# `fields` (e.g. a settings-only save) must not wipe the existing layout
	if fields is not None:
		fields = _validated_visible_fields(form["document_type"], fields)
		_check_host_conditions(doc, fields)
		_check_conditions(fields)
		doc.set("web_form_fields", [])
		for i, f in enumerate(fields):
			doc.append(
				"web_form_fields",
				{
					"fieldname": f.get("fieldname"),
					"label": f.get("label"),
					"fieldtype": f.get("fieldtype"),
					"options": f.get("options"),
					"reqd": 1 if f.get("reqd") else 0,
					"placeholder": f.get("placeholder"),
					"description": f.get("field_description"),
					# conditional-logic rules authored per field in the builder (same as
					# the framework's Web Form fields; evaluated client-side)
					"depends_on": f.get("depends_on") or "",
					"mandatory_depends_on": f.get("mandatory_depends_on") or "",
					"read_only_depends_on": f.get("read_only_depends_on") or "",
					"idx": i + 1,
				},
			)
	_clean_texts(doc)

	# hidden required fields: mandatory fields kept out of the visible form, with
	# the default value applied on submission (see enrich_form_submission). Seeded
	# once on create (e.g. Status); thereafter whatever the builder sends wins.
	hidden = form.get("hidden_fields")
	if hidden is None and not name:
		hidden = _seed_hidden_fields(form["document_type"])
	if isinstance(hidden, str):
		hidden = json.loads(hidden or "[]")
	hidden = _validated_hidden_fields(form["document_type"], hidden or [])
	if doc.crm_published:
		_assert_hidden_defaults_set(hidden)
		assert_guest_selectable_links(doc.web_form_fields)
	doc.crm_hidden_defaults = json.dumps(hidden) if hidden else ""

	doc.save(ignore_permissions=True)
	public_url = get_url(f"/crm-form/{doc.route}")
	return {
		"name": doc.name,
		"route": doc.route,
		"public_url": public_url,
		"embed_code": get_embed_code(public_url, doc.title),
	}


def get_embed_code(public_url: str, title: str | None) -> str:
	"""The iframe snippet the form builder shows; the form allows it only on `allowed_embedding_domains`."""
	title = escape_html(title or _("Web form"))
	return f'<iframe src="{escape_html(public_url)}?embed=1" width="100%" height="640" style="border:0" title="{title}"></iframe>'


def clean_text(text: str | None) -> str | None:
	"""Text for a form without scripts. Frappe's own page of a published form prints it as HTML,
	and saving a Web Form leaves its description and unfinished tags as written."""
	if isinstance(text, str) and HTML_TAG.search(text):
		return sanitize_html(text, always_sanitize=True)
	return text


def _clean_texts(doc):
	for row, keys in [(doc, FORM_TEXT_KEYS), *((f, FIELD_TEXT_KEYS) for f in doc.web_form_fields)]:
		for key in keys:
			row.set(key, clean_text(row.get(key)))


def _check_conditions(fields: list[dict]):
	for f in fields:
		if all(is_plain_condition(f.get(key)) for key in CONDITION_KEYS):
			continue
		frappe.throw(
			_("The condition on {0} is not supported. Use a field name, or a comparison such as {1}.").format(
				frappe.bold(escape_html(f.get("label") or f.get("fieldname"))),
				'<code>eval:doc.country == "India"</code>',
			)
		)


def _check_host_conditions(doc, fields: list[dict]):
	"""A booking page's host sets a condition as a field name only. Sales Managers and
	System Managers also set expressions. Conditions the form already has stay as they are."""
	if set(frappe.get_roles()) & {"System Manager", "Sales Manager"}:
		return
	saved = {
		(row.fieldname, key): row.get(key) or "" for row in doc.web_form_fields for key in CONDITION_KEYS
	}
	for f in fields:
		for key in CONDITION_KEYS:
			condition = f.get(key) or ""
			if condition == saved.get((f.get("fieldname"), key), "") or is_field_name(condition):
				continue
			frappe.throw(
				_(
					"Only a Sales Manager or System Manager can set this condition on {0}. Use a field name as the condition instead."
				).format(f.get("label") or f.get("fieldname")),
				frappe.PermissionError,
			)


def is_field_name(value) -> bool:
	return isinstance(value, str) and bool(FIELD_NAME.fullmatch(value))


def get_crm_form(name: str):
	doc = frappe.get_doc("Web Form", name)
	# scope to CRM's own forms — a Web Form from another app that happens to target
	# CRM Lead/Deal must not be readable/mutable/deletable through this API
	if doc.module != FORM_MODULE or doc.doc_type not in ALLOWED_DOCTYPES:
		frappe.throw(_("Not a CRM form"))
	return doc


# Public form serving + submission run through the framework's own Web Form engine:
# the CRM page (`www/crm_form.py`) renders the published form and posts to the
# built-in `accept()`, which triggers `enrich_form_submission` below via the
# `in_web_form` flag. No CRM-owned guest endpoint is needed for that path.


def enrich_form_submission(doc):
	"""Called from the CRM Lead/Deal `before_insert`: when the record is created via a
	web form, apply the same enrichment the CRM applies on manual creation.

	The framework's Web Form `accept()` just inserts the target doc, so without this
	web submissions would miss Source / Organization / primary Contact. `accept()`
	sets `frappe.flags.in_web_form`, which is how we scope this to web submissions.
	"""
	if not frappe.flags.get("in_web_form"):
		return
	if doc.doctype not in ALLOWED_DOCTYPES:
		return

	_check_form_answers(doc)
	_apply_hidden_defaults(doc)

	# stamp the source so form records are identifiable/filterable
	if doc.meta.has_field("source") and not doc.get("source"):
		doc.source = ensure_form_source()

	capture(
		"web_form_submitted",
		"crm",
		properties={"doctype": doc.doctype, "form": frappe.form_dict.get("web_form")},
	)

	if doc.doctype != "CRM Deal":
		return

	from crm.api.deal.creation import create_contact, create_organization

	wants_organization = doc.get("organization") or doc.get("organization_name")
	wants_contact = not doc.get("contacts") and any(doc.get(f) for f in PERSON_FIELDS)
	if not (wants_organization or wants_contact):
		return

	# Senders without read access to contacts and organizations get the deal back as
	# they sent it: its organization and contact are found or made after the request.
	if not can_read_people():
		doc.flags.submitted_details = {f: doc.get(f) for f in SUBMITTED_DETAIL_FIELDS}
		unset_organization(doc)
		return

	# auto-create the linked Organization from the org name (as the CRM does for deals)
	if not doc.get("organization"):
		doc.organization = create_organization(doc)

	# auto-create & link a primary Contact from the person's details
	if wants_contact:
		doc.append("contacts", {"contact": create_contact(doc), "is_primary": 1})


def unset_organization(doc):
	"""Clear the deal's organization and the values already fetched from it; linking
	the organization later fetches them again."""
	for df in doc.meta.get_fields_to_fetch("organization"):
		doc.set(df.fieldname, None)
	doc.organization = None


def can_read_people() -> bool:
	return frappe.has_permission("Contact", "read") and frappe.has_permission("CRM Organization", "read")


def link_after_submission(doc):
	"""Called from the CRM Deal `after_insert`: queue the organization and contact
	that `enrich_form_submission` left for after the submission is saved."""
	if details := doc.flags.get("submitted_details"):
		frappe.enqueue(
			"crm.api.settings.web_forms.link_submitted_people",
			queue="short",
			enqueue_after_commit=True,
			deal=doc.name,
			details=details,
		)


def link_submitted_people(deal: str, details: dict):
	"""Find or create the Organization and primary Contact of a deal created through
	a web form, from the details it was submitted with."""
	from crm.api.deal.creation import create_contact, create_organization

	details = frappe._dict(details)
	try:
		doc = frappe.get_doc("CRM Deal", deal)
		if not doc.organization:
			doc.organization = details.organization or create_organization(details)
		if not doc.contacts and any(details.get(f) for f in PERSON_FIELDS):
			doc.append("contacts", {"contact": create_contact(details), "is_primary": 1})
		doc.save(ignore_permissions=True)  # nosemgrep: frappe-ignore-permissions
	except Exception:
		frappe.db.rollback()
		frappe.log_error(title=f"Web form: could not link the organization and contact of {deal}")


def _check_form_answers(doc):
	"""Enforce the form's required fields, including "required if" ones, as the page
	shows them. The framework's accept() only checks what the doctype itself makes
	mandatory, so a direct API call could otherwise skip the form's own rules."""
	from crm.utils.form_conditions import check_form_values

	web_form = frappe.form_dict.get("web_form")
	doc_type = web_form and frappe.db.get_value("Web Form", web_form, "doc_type")
	# the posted form name is client-controlled; only a form for this doctype counts
	if doc_type != doc.doctype:
		return
	fields = frappe.get_all(
		"Web Form Field",
		filters={"parent": web_form, "parenttype": "Web Form"},
		fields=[
			"fieldname",
			"fieldtype",
			"label",
			"reqd",
			"depends_on",
			"mandatory_depends_on",
			"read_only_depends_on",
		],
		order_by="idx",
	)
	fields = [f for f in fields if f.fieldname and doc.meta.has_field(f.fieldname)]
	check_form_values(fields, {f.fieldname: doc.get(f.fieldname) for f in fields})


def _apply_hidden_defaults(doc):
	"""Apply the submitting form's hidden-field defaults (e.g. Status) to fields the
	visitor didn't fill, so mandatory values are present before the record is saved."""
	web_form = frappe.form_dict.get("web_form")
	if not web_form:
		return
	# `web_form` comes from the (client-controllable) POST body — only trust a CRM
	# form that targets this exact doctype, else a submission could pull in another
	# form's defaults (or a different doctype's).
	form = frappe.db.get_value("Web Form", web_form, ["doc_type", "crm_hidden_defaults"], as_dict=True)
	if not form or form.doc_type not in ALLOWED_DOCTYPES or form.doc_type != doc.doctype:
		return
	raw = form.crm_hidden_defaults
	if not raw:
		return
	try:
		hidden = json.loads(raw)
	except Exception:
		return
	for h in hidden:
		fieldname = h.get("fieldname")
		default = h.get("default")
		if (
			fieldname
			and default not in (None, "")
			and doc.meta.has_field(fieldname)
			and not doc.get(fieldname)
		):
			doc.set(fieldname, default)
