"""Read a company website for setup, and keep the brand images it found."""

import dataclasses
import mimetypes
from urllib.parse import urlparse

import frappe
import requests
from frappe import _
from urllib3.util import Retry

from crm.automation.reference_flows import FREE_EMAIL_DOMAINS
from crm.domain_enrichment import pipeline
from crm.domain_enrichment.config import get_config
from crm.domain_enrichment.result import Method

# a small crawl, so the setup chat can wait for it
READ_SETTINGS = {"max_pages": 3, "max_depth": 1, "request_timeout": 5, "retry_count": 0, "use_sitemap": 0}
EMAILS_LIMIT = 3
IMAGE_TIMEOUT = 5
IMAGE_MAX_BYTES = 1_000_000
# raster only: an SVG from another site could run script once served from /files
IMAGE_TYPES = {
	"image/png": ".png",
	"image/jpeg": ".jpg",
	"image/gif": ".gif",
	"image/webp": ".webp",
	"image/x-icon": ".ico",
	"image/vnd.microsoft.icon": ".ico",
}


def read_website(url: str) -> dict:
	"""Brand name, logo, favicon, description, emails and contact page of a site. Writes nothing."""
	cfg = get_config()
	cfg = dataclasses.replace(cfg, settings={**cfg.settings, **READ_SETTINGS})
	try:
		result = pipeline.run(url, cfg)
	except ValueError:
		frappe.throw(_("Enter a website address, such as example.com"))
	logo_options = get_logo_options(result)
	return {
		"website": result.website,
		"brand_name": result.brand_name.value or result.company_name.value or "",
		"brand_logo": logo_options[0] if logo_options else "",
		"favicon": keep_raster(result.logo.value),
		"logo_options": logo_options,
		"description": result.description.value or "",
		"emails": [email.value for email in result.emails[:EMAILS_LIMIT]],
		"contact_url": get_contact_url(result.pages_crawled),
		"notes": result.notes,
	}


def get_logo_options(result) -> list[str]:
	"""A structured-data logo first, then the site icon, then its share image."""
	image = result.image
	candidates = [image.value if image.method == Method.JSON_LD else "", result.logo.value, image.value]
	options = []
	for candidate in (keep_raster(url) for url in candidates):
		if candidate and candidate not in options:
			options.append(candidate)
	return options


def keep_raster(url: str) -> str:
	path = urlparse(url or "").path.lower()
	if not url or path.endswith(".svg") or not url.startswith(("http://", "https://")):
		return ""
	return url


def get_contact_url(pages: list[dict]) -> str:
	return next((page["url"] for page in pages if "contact" in urlparse(page["url"]).path.lower()), "")


def get_suggested_website() -> str:
	"""The domain of the user's email, unless it is a free mail provider."""
	email = frappe.db.get_value("User", frappe.session.user, "email") or ""
	domain = email.rpartition("@")[2].lower()
	if not domain or "." not in domain or domain in FREE_EMAIL_DOMAINS:
		return ""
	return domain


def keep_image(value: str | None, fieldname: str) -> str | None:
	"""Keep an uploaded file as it is; copy an image from the web into a public File."""
	if not value or value.startswith(("/files/", "/private/files/")):
		return value
	if not value.startswith(("http://", "https://")):
		frappe.throw(_("{0} must be an uploaded file or a web address").format(fieldname))
	content, extension = download_image(value)
	file = frappe.get_doc(
		doctype="File",
		file_name=f"{fieldname}{extension}",
		content=content,
		is_private=0,
		attached_to_doctype="FCRM Settings",
		attached_to_name="FCRM Settings",
		attached_to_field=fieldname,
	).insert(ignore_permissions=True)
	return file.file_url


def download_image(url: str) -> tuple[bytes, str]:
	"""The image's bytes and file extension, through Frappe's SSRF-guarded session."""
	from frappe.utils.safe_exec import get_safe_request_session, validate_request_url

	validate_request_url(url)
	session = get_safe_request_session()
	for adapter in set(session.adapters.values()):
		adapter.max_retries = Retry(total=0, read=False)  # the guarded session retries 5 times
	try:
		with session.get(url, timeout=IMAGE_TIMEOUT, stream=True) as response:
			extension = get_image_extension(url, response.headers.get("Content-Type", ""))
			if not response.ok or not extension:
				frappe.throw(_("Could not use the image at {0}. Upload it instead.").format(url))
			content = response.raw.read(IMAGE_MAX_BYTES + 1, decode_content=True)
	except requests.RequestException:
		frappe.throw(_("Could not reach the image at {0}. Upload it instead.").format(url))
	if len(content) > IMAGE_MAX_BYTES:
		frappe.throw(_("The image at {0} is larger than 1 MB. Upload a smaller one.").format(url))
	return content, extension


def get_image_extension(url: str, content_type: str) -> str | None:
	content_type = content_type.split(";")[0].strip().lower()
	if content_type in ("", "application/octet-stream"):
		content_type = mimetypes.guess_type(urlparse(url).path)[0] or ""
	return IMAGE_TYPES.get(content_type)
