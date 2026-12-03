import re

import frappe
from frappe import _
from frappe.desk.doctype.custom_sidebar.address import SidebarAddress
from frappe.desk.doctype.custom_sidebar.custom_sidebar import (
	arrangement_of,
	get_resolved_sidebar_items,
	get_sidebar_layer,
	save_sidebar_layer,
)
from frappe.desk.doctype.sidebar.sidebar import item_key
from frappe.permissions import get_doctypes_with_read
from frappe.utils import escape_html

from crm.fcrm.doctype.crm_view_settings.crm_view_settings import get_visibility_filters

SIDEBAR = "Frappe CRM"
SECTION = "Section Break"
VIEW_SECTIONS = {"public_views": "Public Views", "pinned_views": "Pinned Views"}
MAX_ROWS = 50
# Frappe's View item type: `link_doctype` names the view settings DocType and `link_to` one view.
VIEW = "View"
VIEW_SETTINGS = "CRM View Settings"
# Frappe's URL item type: the row opens `url` as a plain link, in a new tab with `open_in_new_tab`.
URL = "URL"
# What a URL row may open: a web address, or a path on this site. A path cannot start with `//` or
# `/\`, which browsers read as another host, and no other scheme is taken (`javascript:` runs code).
SAFE_URL = re.compile(r"(https?://[^\s/?#]+|/(?![/\\]))\S*", re.IGNORECASE)
# The keys of Frappe's layer state that CRM's API returns; a key Frappe adds later stays out.
LAYER_KEYS = ("items", "below", "modified", "item_types", "site_modified")

# The DocType each built-in page lists, and the page's label (also its route name). A layer cannot
# add these again.
BUILT_IN_DOCTYPES = {
	"CRM Lead": "Leads",
	"CRM Deal": "Deals",
	"Contact": "Contacts",
	"CRM Organization": "Organizations",
	"FCRM Note": "Notes",
	"CRM Task": "Tasks",
	"CRM Call Log": "Call Logs",
}


def get_items() -> list[dict]:
	"""The rows the session user sees, in order. Frappe leaves out hidden rows, the rows of a hidden
	section and rows the user cannot read; CRM leaves out saved views the user cannot open."""
	items = get_resolved_sidebar_items(SIDEBAR)
	openable = get_openable_views(items)
	return [item for item in items if not is_view(item) or is_openable(item, openable)]


def get_items_for_boot() -> list[dict] | None:
	"""The rows for the page boot, or None before the migrate that adds the Sidebar record."""
	if not frappe.db.exists("Sidebar", SIDEBAR):
		return None
	return get_items()


def get_site_doctypes() -> list[str]:
	"""The DocTypes the sidebar opens before any user's own layer: shipped rows and the site's layer,
	hidden rows included (a user may show them again). A built-in page opens the DocType it lists."""
	if not frappe.db.exists("Sidebar", SIDEBAR):
		return []
	page_doctypes = {page: doctype for doctype, page in BUILT_IN_DOCTYPES.items()}
	doctypes = []
	for item in arrangement_of(SidebarAddress.of(SIDEBAR), None):
		if item.get("link_type") == "DocType":
			doctypes.append(item["link_to"])
		elif item["type"] == "CRM Page" and item["link_to"] in page_doctypes:
			doctypes.append(page_doctypes[item["link_to"]])
	return doctypes


def get_layer(layer: str) -> dict:
	"""Frappe's editor state for one layer, as `with_no_access` returns it."""
	return with_no_access(get_sidebar_layer(layer, sidebar=SIDEBAR))


def with_no_access(frappe_state: dict) -> dict:
	"""CRM's keys of Frappe's editor state, with `no_access` on rows the user cannot read or open.

	The site layer is not filtered by permission, so its editor sees every row it stores.
	"""
	state = {key: frappe_state[key] for key in LAYER_KEYS if key in frappe_state}
	rows = state["items"] + state["below"]
	readable = set(get_doctypes_with_read())
	openable = get_openable_views(rows)
	for item in rows:
		if item.get("link_type") == "DocType" and item.get("link_to") not in readable:
			item["no_access"] = 1
		elif is_view(item) and not is_openable(item, openable):
			item["no_access"] = 1
	return state


def is_view(item: dict) -> bool:
	"""A row that opens a saved view, in the payload shape Frappe returns."""
	return item.get("type") == VIEW


def is_openable(item: dict, openable: set[str]) -> bool:
	return item.get("link_type") == VIEW_SETTINGS and item.get("link_to") in openable


def get_openable_views(items: list[dict]) -> set[str]:
	"""The names of the saved views among `items` the session user may open: the view exists, is
	not a list's standard settings, is visible to the user, and its DocType is readable."""
	names = view_names(item.get("link_to") for item in items if is_view(item))
	if not names:
		return set()
	readable = set(get_doctypes_with_read())
	views = frappe.get_list(
		VIEW_SETTINGS,
		filters={"name": ["in", names], "is_standard": 0},
		or_filters=get_visibility_filters(frappe.session.user),
		fields=["name", "dt"],
	)
	return {str(view.name) for view in views if view.dt in readable}


def save(layer: str, items: list[dict], modified: str | None, site_modified: str | None) -> dict:
	"""Store `items` as the layer's changes, then return the layer as `get_layer` reads it."""
	check_sent_rows(items)
	return with_no_access(
		save_sidebar_layer(SIDEBAR, layer, items, modified=modified, site_modified=site_modified)
	)


def check_sent_rows(items: list[dict]) -> None:
	"""Refuse a row placed in a View Section, which Frappe's reduce would file under the section
	above. Frappe's save refuses two rows with one identity itself."""
	header = None
	for item in items:
		if item.get("type") in (SECTION, "View Section"):
			header = item
		elif item.get("child") and header and header.get("type") == "View Section":
			frappe.throw(
				_("{0} cannot go in {1}, which fills itself from saved views.").format(
					item.get("label") or item.get("link_to"), _(header.get("label"))
				),
				title=_("View Section"),
			)


def search_doctypes(txt: str, limit: int = 20) -> list[str]:
	"""DocTypes the user can read that have a list to open, by part of the name."""
	readable = set(get_doctypes_with_read())
	names = frappe.get_all(
		"DocType",
		filters={"istable": 0, "issingle": 0, "is_virtual": 0, "name": ["like", f"%{txt}%"]},
		pluck="name",
		order_by="name asc",
	)
	return [name for name in names if name in readable][:limit]


def validate_layer(doc, method=None):
	"""`Custom Sidebar` validate hook: CRM's rules for a layer of its own sidebar.

	It runs after Frappe's own validate, so it sees the rows the layer stores.
	"""
	if doc.sidebar != SIDEBAR:
		return

	rows = doc.sidebar_items
	if len(rows) > MAX_ROWS:
		frappe.throw(
			_("A sidebar layer holds at most {0} rows. Remove some rows, then save again.").format(MAX_ROWS),
			title=_("Too Many Rows"),
		)
	check_added_doctypes(doc)
	check_added_views(doc)
	check_urls(rows)
	check_view_sections(rows)


def check_added_doctypes(doc) -> None:
	"""Refuse a DocType added twice, and a newly added row for a DocType a built-in page opens.
	Rows the layer added before are left alone, as Frappe does for item types."""
	added = set()
	for row, is_new in get_added_rows(doc, "DocType"):
		if is_new and (page := BUILT_IN_DOCTYPES.get(row.link_to)):
			frappe.throw(
				_("{0} already opens {1}.").format(_(page), _(row.link_to)),
				title=_("Built-in Page"),
			)
		check_once(row.link_to, added, _(row.link_to))


def check_added_views(doc) -> None:
	"""Refuse a saved view added twice, and a newly added view the layer's readers may not open:
	the site layer takes public views, a user's layer public views or the user's own. Rows the
	layer added before are left alone; a view that turns private later only hides its row."""
	rows = get_added_rows(doc, VIEW)
	names = [row.link_to for row, is_new in rows if row.link_doctype == VIEW_SETTINGS]
	views = get_views_by_name(names)
	visible = get_views_by_name(names, get_visibility_filters(doc.user))
	added = set()
	for row, is_new in rows:
		view = views.get(row.link_to) if row.link_doctype == VIEW_SETTINGS else None
		label = view.label if view else row.label or row.link_to
		check_once(row.link_to, added, label)
		if is_new:
			check_view_fits_layer(view, label, doc.user, row.link_to in visible)


def get_views_by_name(names: list[str], or_filters: dict | None = None) -> dict[str, frappe._dict]:
	"""Saved views by name, read as the layer's owner would need them, not as the session user."""
	names = view_names(names)
	if not names:
		return {}
	views = frappe.get_all(
		VIEW_SETTINGS,
		filters={"name": ["in", names]},
		or_filters=or_filters,
		fields=["name", "label", "is_standard"],
	)
	return {str(view.name): view for view in views}


def view_names(names) -> list[str]:
	"""The names that can be a saved view's: CRM View Settings names are autoincrement numbers."""
	return [str(name) for name in names if name and str(name).isdigit()]


def check_view_fits_layer(view: dict | None, label: str, user: str | None, is_visible: bool) -> None:
	"""`is_visible`: the layer's readers may open the view, by `get_visibility_filters`."""
	if not view or view.is_standard:
		frappe.throw(_("The view {0} no longer exists.").format(label), title=_("View Not Found"))
	if is_visible:
		return
	if not user:
		frappe.throw(
			_("{0} is a private view. Only public views can be added for everyone.").format(label),
			title=_("Private View"),
		)
	frappe.throw(_("{0} is another user's private view.").format(label), title=_("Private View"))


def get_added_rows(doc, item_type: str) -> list[tuple]:
	"""The layer's added rows of `item_type`, each with whether this save adds it. A row is matched
	to the rows stored before by `item_key`, as Frappe's `validate_added_item_types` does."""
	before = doc.get_doc_before_save()
	stored = {item_key(row) for row in before.sidebar_items if row.added} if before else set()
	return [
		(row, item_key(row) not in stored)
		for row in doc.sidebar_items
		if row.added and row.item_type == item_type
	]


def check_once(link_to: str, added: set[str], label: str) -> None:
	if link_to in added:
		frappe.throw(_("{0} is already in the sidebar.").format(label), title=_("Duplicate Row"))
	added.add(link_to)


def check_urls(rows: list) -> None:
	"""Refuse an added URL row that opens anything but a web address or a path on this site. Every
	added row is checked, not only new ones: it draws as a link for everyone who sees the layer. A row
	that only renames or hides a link from the layer below carries no address of its own."""
	for row in rows:
		if row.added and row.item_type == URL and not is_safe_url(row.url):
			frappe.throw(
				_("{0} must open a web address (https://…) or a path on this site (/…).").format(
					frappe.bold(escape_html(row.label or row.url or _("A link")))
				),
				title=_("Link Not Allowed"),
			)


def is_safe_url(url: str | None) -> bool:
	return bool(url and SAFE_URL.fullmatch(url))


def check_view_sections(rows: list) -> None:
	"""A View Section fills itself from saved views, so no row may be anchored into one."""
	for row in rows:
		anchors = frappe.parse_json(row.anchors or "[]") or []
		section = next(
			(anchor["parent_key"] for anchor in anchors if anchor.get("parent_key") in VIEW_SECTIONS), None
		)
		if section:
			frappe.throw(
				_("{0} cannot go in {1}, which fills itself from saved views.").format(
					row.label or row.link_to or row.key, _(VIEW_SECTIONS[section])
				),
				title=_("View Section"),
			)
