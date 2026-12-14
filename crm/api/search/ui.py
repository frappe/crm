import frappe
from frappe.permissions import get_cached_doctypes_with_read

from crm.api.generic_pages import get_doctype_slugs
from crm.api.search import palette
from crm.api.search.activity import ACTIVITY_MIN_LENGTH, find_activity
from crm.api.search.records import RECORD_MIN_LENGTH, find_records
from crm.create_text_fields import get_cached_create_text_fields
from crm.global_search import get_readable_global_search_doctypes
from crm.palette_recent import RecentItems
from crm.record_actions import get_actions
from crm.record_search import SEARCH_TYPES
from crm.related_records import get_related_records as get_related


# POST too: the released client posts it, and `recent_names` can outgrow a query string
@frappe.whitelist(methods=["GET", "POST"])
@frappe.read_only()
def search(
	query: str = "",
	recent_names: str | None = None,
	include_activity: bool = True,
	include_doctypes: bool = True,
) -> dict[str, list[dict]]:
	"""Return permission-filtered records for the command palette.

	query: the text to look for; under 2 characters returns only `recent` and `upcoming`.
	recent_names: a JSON object of doctype to the names the user opened last, for `recent`.
	include_activity: false leaves `activity` empty, for a client that asks
	`crm.api.search.search_activity` on its own so records need not wait for the slower activity
	index.
	include_doctypes: false leaves `doctypes` empty, for a client that matches the rows of
	`get_searchable_doctypes` itself.

	Returns {matches, doctypes, activity, recent, recent_items, upcoming}: 5 records per sidebar
	doctype and 10 others in `matches`, 8 `doctypes`, 5 `activity` and `upcoming`. With no query,
	`recent` holds the readable records of `recent_names` and of the user's saved recent items, 10
	per doctype, with their titles; `recent_items` the saved items (see `save_recent_items`),
	newest first, a record only while the user can read it.
	Typed record search is `crm.api.search.search_records`; `matches` holds its rows in the older
	shape, the matched fields joined in `keywords`.
	A record opens by its `doctype` and `name`, a doctype's list by its `doctype`, an activity hit
	by `parent_doctype` and `parent_name`, an upcoming item by `reference_doctype` and
	`reference_name` (no name: the doctype's list). `route` and `route_name` are deprecated: set
	for the sidebar doctypes only.
	"""
	query = (query or "").strip()
	with_records = len(query) >= RECORD_MIN_LENGTH
	with_activity = include_activity and len(query) >= ACTIVITY_MIN_LENGTH
	recent, recent_items = (
		palette.get_recent_with_items(palette.parse_recent(recent_names)) if not query else ([], [])
	)
	return {
		"matches": [palette.as_match(row) for row in find_records(query)] if with_records else [],
		"doctypes": palette.search_doctypes(query) if include_doctypes and with_records else [],
		"activity": find_activity(query) if with_activity else [],
		"recent": recent,
		"recent_items": recent_items,
		"upcoming": palette.get_upcoming() if not query else [],
	}


@frappe.whitelist(methods=["POST"])
def save_recent_items(items: list[dict]) -> list[dict]:
	"""Add one device's recent palette items to the user's; return the newest 5.

	items: this device's recent items, newest first, at most 5. A record is {doctype, name,
	used_at}, a palette command {command, used_at}: `command` is a palette row's id, matched against
	the palette's own rows, never run as a route; `used_at` is milliseconds since the epoch. Texts are
	1 to 140 printable characters; a record of a doctype that does not open in CRM is dropped.

	Returns the merged items in the same shape: the newest `used_at` first, each record or command
	once, 5 in all, so two devices that save in turn both keep their items. `search` returns them,
	as `recent_items`, with no query.
	"""
	return RecentItems().add(items)


@frappe.whitelist(methods=["GET"])
def get_searchable_doctypes() -> list[dict]:
	"""List the doctypes the user can read that open in CRM, by name.

	Returns one row per doctype, at most one per doctype on the site: `doctype`; `title_field`, the
	field that names a record; `in_record_search`, true when `crm.api.search.search_records`
	finds its records
	(the sidebar doctypes, and the others in Global Search Settings); `can_create`, true when the
	user may create one; and `create_text_field`, the field a new record's typed name fills:
	`__newname` when the doctype is named by prompt, else its title field when that is plain text the
	user can type into, else null. A client loads it once and matches the query against `doctype`
	itself, then calls `search` with `include_doctypes` false.
	"""
	readable = set(get_cached_doctypes_with_read(frappe.session.user))
	doctypes = sorted(set(get_doctype_slugs().values()) & readable)
	searched = set(SEARCH_TYPES) | set(get_readable_global_search_doctypes(doctypes))
	title_fields = palette.get_title_fields(doctypes)
	creatable = palette.get_creatable_doctypes()
	text_fields = get_cached_create_text_fields()
	return [
		{
			"doctype": doctype,
			"title_field": title_fields.get(doctype) or "name",
			"in_record_search": doctype in searched,
			"can_create": doctype in creatable,
			"create_text_field": text_fields.get(doctype),
		}
		for doctype in doctypes
	]


@frappe.whitelist(methods=["GET"])
def get_record_actions(doctype: str, name: str) -> dict:
	"""Return what the palette needs to act on one record, such as a found lead.

	doctype: the record's doctype, such as "CRM Lead".
	name: the record's name; a record the user cannot read raises DoesNotExistError.

	Returns `status` (the record's status, or null when the doctype has none); `statuses`, the
	statuses the user may set, each {name, color}, in the doctype's order, at most 50, empty when
	the user may not write the record or the status is a workflow's, a submittable doctype's or
	read only; `emails` and `phones`, the record's Email and Phone field values that are set, by
	field name; `_assign`, the users the record is assigned to; `can_write`, true when the user may
	change it or its assignees; `can_email`, true when the user may send email from it.
	"""
	return get_actions(doctype, name)


@frappe.whitelist(methods=["GET"])
def get_related_records(doctype: str, name: str) -> list[dict]:
	"""List the records tied to one record, so its page's search can rank them first.

	doctype: the open record's doctype: "CRM Deal", "CRM Lead", "Contact" or "CRM Organization";
	any other gives no rows.
	name: the open record's name; a record the user cannot read raises DoesNotExistError.

	Returns rows in `crm.api.search.search_records`' shape (`doctype`, `name`, `title` and the searched fields),
	the newest first, at most 20 per relation, only those the user can read: a deal's contacts, its
	organization and the lead it came from; a lead's deals; a contact's deals and organization (by
	`company_name`); an organization's contacts (by `company_name`) and deals.
	"""
	return get_related(doctype, name)
