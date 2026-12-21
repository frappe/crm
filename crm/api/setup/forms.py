import frappe
from frappe.rate_limiter import rate_limit

from crm.api.setup import form_image, form_reader
from crm.api.setup.brand import READ_RATE_LIMIT

# a model call each: fewer than page reads
IMAGE_RATE_LIMIT = 5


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


@frappe.whitelist(methods=["POST"])
@rate_limit(limit=IMAGE_RATE_LIMIT, seconds=60)
def read_form_image(file_url: str) -> dict:
	"""Read a form from a screenshot, for a CRM form to copy; saves nothing.

	One call to the setup agent's Flow model with the image. Returns read_form's shape (url is
	empty); reason is unreadable, not_a_form, no_model or model_failed when no form was read.
	The image's File (PNG, JPG or WebP, under 5 MB) is deleted once read. Needs System Manager.
	file_url: the private File of the screenshot, as upload_file returns it.
	"""
	frappe.only_for("System Manager")
	return form_image.read_form_image(file_url)


@frappe.whitelist(methods=["POST"])
def discard_form_image(file_url: str) -> None:
	"""Delete a screenshot uploaded for read_form_image that will not be read.

	For a Stop between the upload and the read: deletes only the caller's own private,
	unattached upload of that image, found as read_form_image finds it. Needs System Manager.
	file_url: the private File of the screenshot, as upload_file returns it.
	"""
	frappe.only_for("System Manager")
	form_image.get_image_file(file_url).delete(ignore_permissions=True)
