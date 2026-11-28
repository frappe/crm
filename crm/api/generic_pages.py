import frappe
from frappe import _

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


def get_openable_doctypes() -> list[str]:
	"""The doctypes that open in CRM, oldest first: every doctype but singles, child tables and virtual ones.

	A doctype in BUILT_IN_PAGE_DOCTYPES opens its built-in page, any other a generic page.
	Read permission is checked when a page opens, not here.
	"""
	return frappe.get_all(
		"DocType",
		filters={"issingle": 0, "istable": 0, "is_virtual": 0},
		order_by="creation asc, name asc",
		pluck="name",
	)


def get_doctype_slugs() -> dict[str, str]:
	"""Map each URL slug to its doctype, as in `/crm/app/<slug>`.

	The slug is desk's: lowercase, spaces become hyphens. When doctypes share a slug,
	the one created first keeps it and the others have no URL.
	"""
	slugs = {}
	for doctype in get_openable_doctypes():
		slugs.setdefault(doctype.lower().replace(" ", "-"), doctype)
	return slugs


def check_doctype_opens(doctype: str) -> None:
	"""Raise unless the user can open `doctype` in CRM, on its built-in page or a generic one.

	Raises frappe.DoesNotExistError when the doctype does not open in CRM (Invalid Page),
	and frappe.PermissionError when the user cannot read it (Not Permitted).
	"""
	if doctype not in get_openable_doctypes():
		raise frappe.DoesNotExistError(_("{0} does not open in CRM").format(doctype))
	if not frappe.has_permission(doctype, "read"):
		raise frappe.PermissionError(_("You do not have permission to read {0}").format(_(doctype)))
