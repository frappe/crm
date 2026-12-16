import json
from pathlib import Path
from urllib.parse import quote

import frappe
from frappe import _
from frappe.desk.utils import slug
from frappe.utils import get_url

DOCTYPE_SLUGS_CACHE_KEY = "crm:doctype_slugs"

# What the server needs of frontend/src/router.js: the first path words of CRM's own pages,
# and the path of each doctype with a hand-built page. frontend/tests/unit/pageRoutes.test.js
# pins this file to the router.
PAGE_ROUTES = json.loads(Path(__file__).with_name("page_routes.json").read_text())
PAGE_WORDS = frozenset(PAGE_ROUTES["page_words"])
BUILT_IN_PAGES: dict[str, dict[str, str]] = PAGE_ROUTES["built_in_pages"]
BUILT_IN_PAGE_DOCTYPES = tuple(BUILT_IN_PAGES)

# built-in pages that render the generic pages under their old route names; they take the
# generic pages' list defaults. The frontend's BUILT_IN_PAGES comment names the same doctypes.
MOVED_PAGE_DOCTYPES = ("CRM Organization", "Contact")
# built-in pages whose record opens the generic record page; CRM Lead and CRM Deal keep their
# own list pages
GENERIC_RECORD_PAGE_DOCTYPES = (*MOVED_PAGE_DOCTYPES, "CRM Lead", "CRM Deal")


def get_url_to_page(doctype: str, name: str | None = None) -> str | None:
	"""The full URL of `doctype`'s list in CRM, or of its record `name`.

	A doctype with a built-in page gets that page (its list when the page has no record
	form), any other its generic page: /crm/<slug>, or /crm/app/<slug> when a CRM page has
	the slug's word. The name is URL-encoded. Returns None when the doctype does not open in
	CRM. Read permission is checked when the page opens, not here.
	"""
	page = BUILT_IN_PAGES.get(doctype)
	if page:
		list_path, form_path = page["list"], page.get("form")
	else:
		doctype_slug = get_doctype_slug(doctype)
		if not doctype_slug:
			return None
		list_path = form_path = f"app/{doctype_slug}" if doctype_slug in PAGE_WORDS else doctype_slug

	path = f"{form_path}/{quote(str(name), safe='')}" if name and form_path else list_path
	return get_url(f"/crm/{path}", allow_header_override=False)


def has_hand_built_page(doctype: str) -> bool:
	"""Whether `doctype` opens a hand-built page, not a generic one under a built-in route."""
	return doctype in BUILT_IN_PAGE_DOCTYPES and doctype not in MOVED_PAGE_DOCTYPES


def get_openable_doctypes() -> list[str]:
	"""The doctypes that open in CRM, oldest first.

	A doctype in BUILT_IN_PAGE_DOCTYPES opens its built-in page, any other a generic page.
	Read permission is checked when a page opens, not here.
	"""
	doctypes = frappe.get_all(
		"DocType",
		fields=["name", "issingle", "istable", "is_virtual"],
		order_by="creation asc, name asc",
	)
	return [doctype.name for doctype in doctypes if opens_in_crm(doctype)]


def doctype_opens_in_crm(doctype: str | None) -> bool:
	"""Whether `doctype`'s records open in CRM; False for a doctype that does not exist."""
	# get_meta would raise, and leave its "not found" message for the user
	if not doctype or not frappe.db.exists("DocType", doctype, cache=True):
		return False
	return opens_in_crm(frappe.get_meta(doctype))


def opens_in_crm(doctype) -> bool:
	"""Every doctype opens in CRM but singles, child tables and virtual doctypes.

	doctype: its Meta, or a DocType row with issingle, istable and is_virtual.
	"""
	return not (doctype.issingle or doctype.istable or doctype.is_virtual)


def get_doctype_slugs() -> dict[str, str]:
	"""Map each URL slug to its doctype, as in `/crm/<slug>`.

	The slug is desk's: lowercase, spaces become hyphens. When doctypes share a slug,
	the one created first keeps it and the others have no URL. Cached with the
	`metadata_version` it was built at: Frappe resets that whenever it clears a doctype's
	cache, as on a DocType delete, which runs no doc events.
	"""
	# generated as Frappe's boot does when Redis lost it, so no map is cached under None
	metadata_version = frappe.cache.get_value("metadata_version") or frappe.reset_metadata_version()
	cached = frappe.cache.get_value(DOCTYPE_SLUGS_CACHE_KEY)
	if cached and cached.get("metadata_version") == metadata_version:
		return cached["slugs"]

	slugs = build_doctype_slugs()
	frappe.cache.set_value(DOCTYPE_SLUGS_CACHE_KEY, {"metadata_version": metadata_version, "slugs": slugs})
	return slugs


def build_doctype_slugs() -> dict[str, str]:
	slugs = {}
	for doctype in get_openable_doctypes():
		slugs.setdefault(slug(doctype), doctype)
	return slugs


def get_doctype_slug(doctype: str) -> str | None:
	"""`doctype`'s URL slug, or None when it has none (it does not open, or an older doctype has the slug)."""
	doctype_slug = slug(doctype)
	return doctype_slug if get_doctype_slugs().get(doctype_slug) == doctype else None


def clear_doctype_slugs(*args, **kwargs) -> None:
	"""Drop the cached slug map; a DocType doc event and an after_migrate hook."""
	frappe.cache.delete_value(DOCTYPE_SLUGS_CACHE_KEY)


def check_doctype_opens(doctype: str) -> None:
	"""Raise unless the user can open `doctype` in CRM, on its built-in page or a generic one.

	Raises frappe.DoesNotExistError when the doctype does not open in CRM (Invalid Page),
	and frappe.PermissionError when the user cannot read it (Not Permitted).
	"""
	# get_meta is cached, and raises DoesNotExistError for an unknown doctype
	if not opens_in_crm(frappe.get_meta(doctype)):
		raise frappe.DoesNotExistError(_("{0} does not open in CRM").format(doctype))
	if not frappe.has_permission(doctype, "read"):
		raise frappe.PermissionError(_("You do not have permission to read {0}").format(_(doctype)))
