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
# Frappe's View item type: `link_doctype` names the view settings DocType and `link_to` one view.
VIEW = "View"
VIEW_SETTINGS = "CRM View Settings"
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
	"""The rows the session user sees, in order: hidden rows, the rows of a hidden section and saved
	views the user cannot open are left out. Frappe has already dropped the rows the user cannot read."""
	items = arrangement_of(SidebarAddress.of(SIDEBAR), frappe.session.user)
	openable = get_openable_views(items)
	shown = []
	section_hidden = False
	for item in items:
		if item["type"] == SECTION:
			section_hidden = bool(item["hidden"])
		if item["hidden"] or (item.get("child") and section_hidden):
			continue
		if is_view(item) and item["link_to"] not in openable:
			continue
		shown.append(item)
	return shown


def get_items_for_boot() -> list[dict] | None:
	"""The rows for the page boot, or None before the migrate that adds the Sidebar record."""
	if not frappe.db.exists("Sidebar", SIDEBAR):
		return None
	return get_items()


def get_layer(layer: str) -> dict:
	"""Frappe's editor state for one layer, with `no_access` on rows the user cannot read or open.

	The site layer is not filtered by permission, so its editor sees every row it stores.
	"""
	frappe_state = get_sidebar_layer(layer, sidebar=SIDEBAR)
	state = {key: frappe_state[key] for key in LAYER_KEYS if key in frappe_state}
	rows = state["items"] + state["below"]
	readable = set(get_doctypes_with_read())
	openable = get_openable_views(rows)
	for item in rows:
		if item.get("link_type") == "DocType" and item.get("link_to") not in readable:
			item["no_access"] = 1
		elif is_view(item) and item.get("link_to") not in openable:
			item["no_access"] = 1
	return state


def is_view(item: dict) -> bool:
	"""A row that opens a saved view, in the payload shape Frappe returns."""
	return item.get("type") == VIEW


def get_openable_views(items: list[dict]) -> set[str]:
	"""The names of the saved views among `items` the session user may open: the view exists, is
	not a list's standard settings, is public or the user's own, and its DocType is readable."""
	names = [item["link_to"] for item in items if is_view(item) and item.get("link_to")]
	if not names:
		return set()
	readable = set(get_doctypes_with_read())
	views = frappe.get_list(
		VIEW_SETTINGS,
		filters={"name": ["in", names], "is_standard": 0},
		fields=["name", "dt", "public", "user"],
	)
	user = frappe.session.user
	return {str(view.name) for view in views if (view.public or view.user == user) and view.dt in readable}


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
	rows_by_key = {}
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
		if present := rows_by_key.get(key):
			frappe.throw(
				_("{0} is already in the sidebar.").format(_(row_name(present))),
				title=_("Duplicate Row"),
			)
		rows_by_key[key] = item


def row_name(item: dict) -> str:
	"""What a refusal calls a row. A view's name is a number, so a view is called by its label."""
	if is_view(item):
		return item.get("label") or ""
	return item.get("link_to") or item.get("label") or ""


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
	check_view_sections(rows)


def check_added_doctypes(doc) -> None:
	"""Refuse a DocType added twice, and a newly added row for a DocType a built-in page opens.
	Rows the layer added before are left alone, as Frappe does for item types."""
	rows, stored = get_added_rows(doc, "DocType")
	added = set()
	for row in rows:
		if row.link_to not in stored and (page := BUILT_IN_DOCTYPES.get(row.link_to)):
			frappe.throw(
				_("{0} already opens {1}.").format(_(page), _(row.link_to)),
				title=_("Built-in Page"),
			)
		check_once(row.link_to, added, _(row.link_to))


def check_added_views(doc) -> None:
	"""Refuse a saved view added twice, and a newly added view the layer's readers may not open:
	the site layer takes public views, a user's layer public views or the user's own. Rows the
	layer added before are left alone; a view that turns private later only hides its row."""
	rows, stored = get_added_rows(doc, VIEW)
	added = set()
	for row in rows:
		view = row.link_doctype == VIEW_SETTINGS and frappe.db.get_value(
			VIEW_SETTINGS, row.link_to, ["label", "public", "user", "is_standard"], as_dict=True
		)
		label = view.label if view else row.label or row.link_to
		check_once(row.link_to, added, label)
		if row.link_to not in stored:
			check_view_fits_layer(view, label, doc.user)


def check_view_fits_layer(view: dict | None, label: str, user: str | None) -> None:
	if not view or view.is_standard:
		frappe.throw(_("The view {0} no longer exists.").format(label), title=_("View Not Found"))
	if view.public:
		return
	if not user:
		frappe.throw(
			_("{0} is a private view. Only public views can be added for everyone.").format(label),
			title=_("Private View"),
		)
	if view.user != user:
		frappe.throw(_("{0} is another user's private view.").format(label), title=_("Private View"))


def get_added_rows(doc, item_type: str) -> tuple[list, set[str]]:
	"""The layer's added rows of `item_type`, and the `link_to` of those it had stored before."""
	before = doc.get_doc_before_save()
	stored = {row.link_to for row in before.sidebar_items if row.added} if before else set()
	return [row for row in doc.sidebar_items if row.added and row.item_type == item_type], stored


def check_once(link_to: str, added: set[str], label: str) -> None:
	if link_to in added:
		frappe.throw(_("{0} is already in the sidebar.").format(label), title=_("Duplicate Row"))
	added.add(link_to)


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
