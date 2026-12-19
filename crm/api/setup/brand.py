import frappe
from frappe import _
from frappe.rate_limiter import rate_limit

from crm.api.setup import website

READ_RATE_LIMIT = 10


@frappe.whitelist(methods=["POST"])
@rate_limit(limit=READ_RATE_LIMIT, seconds=60)
def read_website(url: str) -> dict:
	"""Read a company website for its brand; saves nothing.

	A POST because it fetches up to 3 pages of another site (5 s each). Returns website,
	brand_name, brand_logo, favicon, logo_options (up to 3 image URLs), description, emails
	(up to 3), contact_url and notes (why little was found). Needs System Manager.
	url: the website, such as example.com.
	"""
	frappe.only_for("System Manager")
	return website.read_website(url)


@frappe.whitelist(methods=["POST"])
def save_brand(brand_name: str, brand_logo: str | None = None, favicon: str | None = None) -> dict:
	"""Save the CRM's brand name, logo and favicon; returns the saved values.

	An image given as a web address is copied into a public File first. Needs System Manager.
	brand_name: the name in the sidebar and the browser tab.
	brand_logo: an uploaded file URL, a web address, or null for none.
	favicon: an uploaded file URL, a web address, or null for none.
	"""
	frappe.only_for("System Manager")
	brand_name = (brand_name or "").strip()
	if not brand_name:
		frappe.throw(_("Enter a brand name"))
	values = {
		"brand_name": brand_name,
		"brand_logo": website.keep_image(brand_logo, "brand_logo"),
		"favicon": website.keep_image(favicon, "favicon"),
	}
	settings = frappe.get_single("FCRM Settings")
	settings.update(values)
	settings.save()
	return values
