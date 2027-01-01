import frappe
from frappe.utils import get_system_timezone

from crm.api.booking import WEEKDAYS, valid_timezone
from crm.api.settings import system_defaults, web_forms
from crm.api.settings.email_accounts import (  # released import path
	email_service_config,
	make_email_account,
)
from crm.demo import data as demo_data

ASSIGNMENT_RULE_DOCTYPES = ("CRM Lead", "CRM Deal")
ASSIGNMENT_RULES_LIMIT = 500
# The fields the Business Holidays page edits; anything else in `values` is ignored.
HOLIDAY_LIST_FIELDS = ("description", "from_date", "to_date", "holidays", "recurring_holidays")


@frappe.whitelist(methods=["POST"])
def create_email_account(data: dict) -> str:
	"""Create an Email Account from a provider preset and return its name.

	Throws for an unknown service or when the IMAP credentials fail.
	data: service (GMail, Outlook, Yahoo, Yandex, Sendgrid, SparkPost or Frappe Mail),
	email_id, email_account_name, password (or api_key, api_secret and frappe_mail_site
	for Frappe Mail), enable_incoming, enable_outgoing, default_incoming, default_outgoing
	and create_lead_from_incoming_email.
	"""
	return make_email_account(data)


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_assignment_rules_list() -> list[dict]:
	"""Return the assignment rules of leads and deals, at most 500.

	Each row has name, description, disabled, priority and users_exists (the rule has users).
	"""
	frappe.has_permission("Assignment Rule", "read", throw=True)
	rules = frappe.get_list(
		"Assignment Rule",
		filters={"document_type": ["in", ASSIGNMENT_RULE_DOCTYPES]},
		fields=["name", "description", "disabled", "priority"],
		limit=ASSIGNMENT_RULES_LIMIT,
	)
	with_users = set(
		frappe.get_all(
			"Assignment Rule User",
			filters={"parenttype": "Assignment Rule", "parent": ["in", [r.name for r in rules] or [""]]},
			pluck="parent",
			distinct=True,
		)
	)
	return [{**rule, "users_exists": rule.name in with_users} for rule in rules]


@frappe.whitelist(methods=["POST"])
def duplicate_assignment_rule(docname: str, new_name: str) -> dict:
	"""Copy an assignment rule under a new name and return the new rule.

	docname: the rule to copy.
	new_name: the name of the copy.
	"""
	frappe.has_permission("Assignment Rule", "read", docname, throw=True)
	doc = frappe.get_doc("Assignment Rule", docname)
	doc.name = new_name
	doc.assignment_rule_name = new_name
	doc.insert()
	return doc.as_dict(no_nulls=True)


@frappe.whitelist(methods=["POST"])
def save_holiday_list(name: str, values: dict) -> str:
	"""Save a holiday list and rename it in one go; returns the name it ends with.

	A failed rename leaves the list as it was.
	name: the CRM Holiday List to save.
	values: holiday_list_name (the new name), description, from_date, to_date, holidays
	and recurring_holidays. Other keys are ignored.
	"""
	new_name = values.get("holiday_list_name", name)
	frappe.db.savepoint("save_holiday_list")
	try:
		doc = frappe.get_doc("CRM Holiday List", name)
		doc.update({field: values[field] for field in HOLIDAY_LIST_FIELDS if field in values})
		doc.save()
		if new_name != name:
			name = frappe.rename_doc("CRM Holiday List", name, new_name)
	except Exception:
		frappe.db.rollback(save_point="save_holiday_list")
		raise
	return name


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_system_defaults() -> dict:
	"""Return the site's currency, number, date and time formats. Needs a manager.

	The keys are currency, currency_precision, number_format, float_precision, date_format
	and time_format.
	"""
	return system_defaults.get_system_defaults()


@frappe.whitelist(methods=["POST"])
def save_system_defaults(values: dict) -> dict:
	"""Save the formats and return them as get_system_defaults does.

	Needs a manager.
	values: the formats to change, by the keys of get_system_defaults. Other keys are ignored.
	"""
	return system_defaults.save_system_defaults(values)


@frappe.whitelist(methods=["POST"])
def discard_demo_data() -> None:
	"""Delete the demo data and keep it from being created again. Needs a manager."""
	frappe.only_for(["Sales Manager", "System Manager"], True)
	demo_data.discard_demo_data()


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def list_forms() -> list[dict]:
	"""Return the CRM web forms, newest change first. Needs a manager.

	Each row has name, title, route, document_type (CRM Lead or CRM Deal), published and modified.
	Forms owned by a booking page are left out.
	"""
	web_forms.check_manager()
	return frappe.get_all(
		"Web Form",
		filters={
			"module": web_forms.FORM_MODULE,
			"doc_type": ["in", web_forms.ALLOWED_DOCTYPES],
			"name": ["not in", web_forms.booking_page_forms() or [""]],
		},
		fields=[
			"name",
			"title",
			"route",
			"doc_type as document_type",
			"crm_published as published",
			"modified",
		],
		order_by="modified desc",
	)


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_form_config(name: str) -> dict:
	"""Return a CRM web form: its settings, fields and hidden_fields.

	name: the Web Form.
	"""
	web_forms.check_manager(name)
	return web_forms.form_config(web_forms.get_crm_form(name))


@frappe.whitelist(methods=["POST"])
def save_form(name: str | None, form: dict) -> dict:
	"""Create or update a CRM web form; returns its name, route and public links.

	Returns name, route, public_url (the form's page) and embed_code (an iframe snippet; it
	loads only on allowed_embedding_domains).
	name: the Web Form to update, or null to create one.
	form: title, route, document_type (CRM Lead or CRM Deal), published, description,
	submit_button_label, success_message, redirect_url, allowed_embedding_domains, fields
	(rows of fieldname, label, fieldtype, reqd, placeholder, field_description and the
	depends_on rules) and hidden_fields (rows of fieldname and default).
	"""
	web_forms.check_manager(name)
	return web_forms.save_form(name, form)


@frappe.whitelist(methods=["POST"])
def set_published(name: str, published: bool) -> None:
	"""Publish or unpublish a CRM web form.

	name: the Web Form.
	published: true to publish; every hidden field needs a default first.
	"""
	web_forms.check_manager()
	web_forms.set_published(name, published)


@frappe.whitelist(methods=["POST"])
def delete_form(name: str) -> None:
	"""Delete a CRM web form.

	name: the Web Form.
	"""
	web_forms.check_manager()
	web_forms.get_crm_form(name)
	frappe.delete_doc("Web Form", name, ignore_permissions=True)


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def list_booking_pages() -> list[dict]:
	"""Return the booking pages the user can read, newest first.

	Each row has name, title, route, enabled, duration, location_type, document_type,
	hosts (user names) and bookings (a count).
	"""
	pages = frappe.get_list(
		"CRM Booking Page",
		fields=["name", "title", "route", "enabled", "duration", "location_type", "document_type"],
		order_by="creation desc",
	)
	names = [p.name for p in pages] or [""]
	hosts = frappe.get_all(
		"CRM Booking Page Host",
		filters={"parenttype": "CRM Booking Page", "parent": ["in", names]},
		fields=["parent", "user"],
		order_by="idx",
	)
	counts = dict(
		frappe.get_all(
			"CRM Booking",
			filters={"booking_page": ["in", names]},
			fields=["booking_page", {"COUNT": "*", "as": "count"}],
			group_by="booking_page",
			as_list=True,
		)
	)
	for page in pages:
		page.hosts = [h.user for h in hosts if h.parent == page.name]
		page.bookings = counts.get(page.name, 0)
	return pages


@frappe.whitelist(methods=["POST"])
def create_booking_page(title: str, route: str, document_type: str = "CRM Lead") -> str:
	"""Create a disabled booking page hosted by the current user; returns its name.

	It is open 9 to 5 on weekdays, in the user's time zone.
	title: the page title.
	route: the address part after /crm-book/.
	document_type: what a booking creates: CRM Lead or CRM Deal.
	"""
	user_timezone = frappe.db.get_value("User", frappe.session.user, "time_zone")
	page = frappe.get_doc(
		{
			"doctype": "CRM Booking Page",
			"title": title,
			"route": route,
			"enabled": 0,
			"document_type": document_type,
			"timezone": valid_timezone(user_timezone) or get_system_timezone(),
			"hosts": [{"user": frappe.session.user}],
			"availability": [
				{"workday": day, "start_time": "09:00:00", "end_time": "17:00:00"} for day in WEEKDAYS[:5]
			],
		}
	).insert()
	return page.name
