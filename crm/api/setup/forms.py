import frappe
from frappe.rate_limiter import rate_limit

from crm.api.setup import form_reader
from crm.api.setup.brand import READ_RATE_LIMIT


@frappe.whitelist(methods=["POST"])
@rate_limit(limit=READ_RATE_LIMIT, seconds=60)
def read_form(url: str) -> dict:
	"""Read the contact form on a web page, for a CRM form to copy; saves nothing.

	A POST because it fetches one page of another site, 5 s at most. Returns url, title, sections
	([{label, columns}]), fields (up to 40: label, type, required, options, lead_field, section,
	column), more_fields, reason (unreachable, no_form or script_form when no form was read) and
	provider (the form tool behind a script_form, such as HubSpot). Needs System Manager.
	url: the page with the form, such as example.com/contact.
	"""
	frappe.only_for("System Manager")
	return form_reader.read_form(url)
