import frappe
from frappe import _
from frappe.desk.doctype.custom_sidebar.address import SidebarAddress
from frappe.desk.doctype.custom_sidebar.custom_sidebar import (
	arrangement_of,
	get_sidebar_layer,
	layer_user,
	save_layer,
)
from frappe.desk.doctype.sidebar.sidebar import item_key
from frappe.permissions import get_doctypes_with_read

SIDEBAR = "Frappe CRM"
SECTION = "Section Break"
VIEW_SECTIONS = {"public_views": "Public Views", "pinned_views": "Pinned Views"}
MAX_ROWS = 50
# The keys of Frappe's layer state that CRM's API returns; a key Frappe adds later stays out.
LAYER_KEYS = ("items", "below", "modified", "item_types", "site_modified")

# The DocType each built-in page lists, and the page's label. A layer cannot add these again.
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
	"""The rows the session user sees, in order: hidden rows and the rows of a hidden section are
	left out. Frappe has already dropped the rows the user cannot read."""
	items = arrangement_of(SidebarAddress.of(SIDEBAR), frappe.session.user)
	shown = []
	section_hidden = False
	for item in items:
		if item["type"] == SECTION:
			section_hidden = bool(item["hidden"])
		if item["hidden"] or (item.get("child") and section_hidden):
			continue
		shown.append(item)
	return shown


def get_items_for_boot() -> list[dict] | None:
	"""The rows for the page boot, or None before the migrate that adds the Sidebar record."""
	if not frappe.db.exists("Sidebar", SIDEBAR):
		return None
	return get_items()


def get_layer(layer: str) -> dict:
	"""Frappe's editor state for one layer, with `no_access` on rows the user cannot read.

	The site layer is not filtered by permission, so its editor sees every row it stores.
	"""
	frappe_state = get_sidebar_layer(layer, sidebar=SIDEBAR)
	state = {key: frappe_state[key] for key in LAYER_KEYS if key in frappe_state}
	readable = set(get_doctypes_with_read())
	for item in state["items"] + state["below"]:
		if item.get("link_type") == "DocType" and item.get("link_to") not in readable:
			item["no_access"] = 1
	return state


def save(layer: str, items: list[dict], modified: str | None, site_modified: str | None) -> dict:
	"""Store `items` as the layer's changes, then return the layer as `get_layer` reads it."""
	check_sent_rows(items)
	address = SidebarAddress.of(SIDEBAR)
	save_layer(address, layer_user(address, layer), items, modified=modified, site_modified=site_modified)
	return get_layer(layer)


def check_sent_rows(items: list[dict]) -> None:
	"""Refuse what Frappe's reduce would hide: a row placed in a View Section (Frappe files it under
	the section above) and two rows with one identity, such as a DocType sent twice or two
	sections with one label (Frappe keeps one of them)."""
	header = None
	keys = set()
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
		key = item.get("key") or item_key(item)
		if key in keys:
			frappe.throw(
				_("{0} is already in the sidebar.").format(_(item.get("link_to") or item.get("label") or "")),
				title=_("Duplicate Row"),
			)
		keys.add(key)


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
	check_view_sections(rows)


def check_added_doctypes(doc) -> None:
	"""Refuse a DocType added twice, and a newly added row for a DocType a built-in page opens.
	Rows the layer added before are left alone, as Frappe does for item types."""
	before = doc.get_doc_before_save()
	stored = {row.link_to for row in before.sidebar_items if row.added} if before else set()
	added = set()
	for row in doc.sidebar_items:
		if not row.added or row.item_type != "DocType":
			continue
		if row.link_to not in stored and (page := BUILT_IN_DOCTYPES.get(row.link_to)):
			frappe.throw(
				_("{0} already opens {1}.").format(_(page), _(row.link_to)),
				title=_("Built-in Page"),
			)
		if row.link_to in added:
			frappe.throw(
				_("{0} is already in the sidebar.").format(_(row.link_to)),
				title=_("Duplicate Row"),
			)
		added.add(row.link_to)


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
