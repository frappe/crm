import frappe
from frappe.model import default_fields, no_value_fields, optional_fields, table_fields

from crm.api.view_defaults import get_default_list_columns
from crm.page_scripts.names import SiteNames

LAYOUT_BREAKS = ("Section Break", "Column Break", "Tab Break", "Fold", "Heading")
SIDE_PANEL = "Side Panel"
NOT_SHOWN = "no tab or panel"
NOTE = "Fields as name:type, grouped by where the page shows them; tabs.activate takes the tab name."
TYPED_OPTIONS = ("Link", *table_fields)
KANBAN_COUNTS = ("_email_count", "_comment_count", "_task_count", "_note_count")
# a Select field with more options lists this many, then a marker
LISTED_OPTIONS = 30
OPTIONS_NOTE = "options: each Select field's values, the keys of a column's badge, icon or tooltip map."
LIST_NOTE = (
	"Row fields as name:type. A row has the loaded ones; add any other a function reads from row to fetch."
)
KANBAN_NOTE = (
	"Card fields as name:type. A card has the loaded ones and the List page script's fetch; add any other "
	"a function reads from row to that fetch."
)
CARDS_NOTE = (
	"Card fields as name:type. A card has the loaded ones, the fields cards.js names and the List page "
	"script's fetch; add any other a function reads from row to that fetch."
)
NOTES = {"List": LIST_NOTE, "Kanban": KANBAN_NOTE, "Cards": CARDS_NOTE}
# Frappe's own fields a row may load, by type
STANDARD_FIELD_TYPES = {
	"name": "Data",
	"owner": "Link",
	"modified_by": "Link",
	"creation": "Datetime",
	"modified": "Datetime",
}


class DocFields:
	"""The doctype's fields as name:type, grouped by the tab or side panel that shows them.

	A group's key names its places, such as "tab details + side panel". Table fields the page does
	not draw are left out, as `keys.fields.tables` leaves them out.
	"""

	def __init__(self, names: SiteNames):
		self.names = names
		self.schema = names.schema
		self.tabs = self.schema.get_key_on_page("tabs")

	def get(self) -> dict:
		groups = {}
		for df in self.names.meta.fields:
			if df.fieldtype in LAYOUT_BREAKS or self.is_hidden_table(df):
				continue
			groups.setdefault(self.get_place(df), []).append(describe_field(df))
		ordered = sorted(groups, key=lambda place: place == NOT_SHOWN)
		return {"note": NOTE, **{place: ",".join(groups[place]) for place in ordered}}

	def get_place(self, df) -> str:
		if df.hidden:
			return NOT_SHOWN
		layouts = self.names.layouts
		tabs = [
			tab for tab, layout in (self.tabs.get("layouts") or {}).items() if df.fieldname in layouts[layout]
		]
		places = [f"tab {tab}" for tab in tabs]
		if df.fieldname in layouts[SIDE_PANEL]:
			places.append("side panel")
		return " + ".join(places) or NOT_SHOWN

	def is_hidden_table(self, df) -> bool:
		return df.fieldtype in table_fields and df.fieldname not in self.names.page_tables


def describe_field(df) -> str:
	if df.fieldtype in TYPED_OPTIONS and df.options:
		return f"{df.fieldname}:{df.fieldtype} {df.options}"
	return f"{df.fieldname}:{df.fieldtype}"


class ListFields:
	"""The fields a List, Kanban or Cards page's rows may have, and those every row loads.

	Every row loads the title and image fields and `docstatus` on a submittable doctype; a list
	row also the doctype's default list rows (its controller's `default_list_data`, else the
	meta's), and a board card the activity counts. A card loads the fields cards.js names. A
	List script's `fetch` loads any other field.
	"""

	def __init__(self, schema):
		self.schema = schema
		self.meta = frappe.get_meta(schema.doctype)

	@property
	def names(self) -> list[str]:
		"""Each field a row may load: the doctype's value fields and Frappe's own."""
		own = [df.fieldname for df in self.value_fields]
		standard = [name for name in (*default_fields, *optional_fields) if name != "doctype"]
		return unique([*own, *standard, *self.count_names])

	@property
	def default_names(self) -> list[str]:
		"""The fields every row loads, whatever the user's columns."""
		meta = self.meta
		extra = ["name", meta.title_field, meta.image_field, "docstatus" if meta.is_submittable else None]
		rows = [] if self.schema.view == "Cards" else get_default_list_columns(self.schema.doctype)[1] or []
		return unique([name for name in (*rows, *extra, *self.count_names) if name])

	@property
	def select_options(self) -> dict[str, list[str]]:
		"""Each Select field's options, which a column's map by value names."""
		return {
			df.fieldname: [option for option in (df.options or "").split("\n") if option]
			for df in self.value_fields
			if df.fieldtype == "Select"
		}

	@property
	def field_types(self) -> dict[str, str]:
		"""Each field a row may load, with its type."""
		return {**STANDARD_FIELD_TYPES, **{df.fieldname: df.fieldtype for df in self.value_fields}}

	@property
	def count_names(self) -> list[str]:
		return list(KANBAN_COUNTS) if self.schema.view == "Kanban" else []

	@property
	def value_fields(self) -> list:
		return [
			df
			for df in self.meta.fields
			if df.fieldtype not in no_value_fields and df.fieldtype not in table_fields
		]

	@property
	def listed_options(self) -> dict[str, list[str]]:
		"""select_options for an agent: a long list ends with a "+N more" marker, which is no option."""
		return {
			fieldname: options[:LISTED_OPTIONS] + [f"+{len(options) - LISTED_OPTIONS} more"]
			if len(options) > LISTED_OPTIONS
			else options
			for fieldname, options in self.select_options.items()
		}

	def get(self) -> dict:
		"""The fields as name:type: those every row loads, then the others a script adds to `fetch`.

		With Select fields, `options` maps each to its values.
		"""
		fields = {df.fieldname: describe_field(df) for df in self.value_fields}
		default = self.default_names
		other = [name for name in fields if name not in default]
		note = NOTES[self.schema.view]
		options = self.listed_options
		described = {
			"note": f"{note} {OPTIONS_NOTE}" if options else note,
			"loaded": ",".join(fields.get(name, name) for name in default),
			"fetch": ",".join(fields[name] for name in other),
		}
		return {**described, "options": options} if options else described


def unique(names: list[str]) -> list[str]:
	return list(dict.fromkeys(names))
