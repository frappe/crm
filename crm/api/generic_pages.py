import frappe
from frappe import _

DOCTYPE_SLUGS_CACHE_KEY = "crm:doctype_slugs"

# doctypes with a hand-built page in frontend/src/router.js; they open there, not on a generic
# page. BUILT_IN_PAGES in frontend/src/utils/doctypeRoutes.js lists the same doctypes.
BUILT_IN_PAGE_DOCTYPES = (
	"CRM Lead",
	"CRM Deal",
	"Contact",
	"CRM Organization",
	"FCRM Note",
	"CRM Task",
	"CRM Call Log",
	"Data Import",
)

# built-in pages that render the generic pages under their old route names; they take the
# generic pages' list defaults. The frontend's BUILT_IN_PAGES comment names the same doctypes.
MOVED_PAGE_DOCTYPES = ("CRM Organization",)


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


def opens_in_crm(doctype) -> bool:
	"""Every doctype opens in CRM but singles, child tables and virtual doctypes.

	doctype: its Meta, or a DocType row with issingle, istable and is_virtual.
	"""
	return not (doctype.issingle or doctype.istable or doctype.is_virtual)


def get_doctype_slugs() -> dict[str, str]:
	"""Map each URL slug to its doctype, as in `/crm/app/<slug>`.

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
		slugs.setdefault(doctype.lower().replace(" ", "-"), doctype)
	return slugs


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
