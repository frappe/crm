from functools import cached_property

from frappe.model import table_fields

from crm.page_scripts.names import SiteNames

LAYOUT_BREAKS = ("Section Break", "Column Break", "Tab Break", "Fold", "Heading")
SIDE_PANEL = "Side Panel"
NOT_SHOWN = "no tab or panel"
TYPED_OPTIONS = ("Link", *table_fields)


class DocFields:
	"""The doctype's fields as name:type, grouped by the tab or side panel that shows them.

	A group's key names its places, such as "tab data + side panel". Table fields the page does
	not draw are left out, as `keys.fields.tables` leaves them out.
	"""

	def __init__(self, names: SiteNames):
		self.names = names
		self.schema = names.schema
		self.tabs = self.schema.get_key_on_page("tabs")

	@cached_property
	def phone_tabs(self) -> list[str]:
		when = self.tabs.get("builtinWhen") or {}
		return [tab for tab in self.tabs.get("layouts") or {} if when.get(tab) == "phone only"]

	@property
	def note(self) -> str:
		note = "Fields as name:type, grouped by where the page shows them; tabs.activate takes the tab name."
		for tab in self.phone_tabs:
			place = self.tabs["layouts"][tab].lower()
			note += f" '{tab}' is a tab on a phone only (the {place} there); a desktop has no '{tab}' tab."
		return note

	def get(self) -> dict:
		groups = {}
		for df in self.names.meta.fields:
			if df.fieldtype in LAYOUT_BREAKS or self.is_hidden_table(df):
				continue
			groups.setdefault(self.get_place(df), []).append(describe_field(df))
		ordered = sorted(groups, key=lambda place: place == NOT_SHOWN)
		return {"note": self.note, **{place: ",".join(groups[place]) for place in ordered}}

	def get_place(self, df) -> str:
		if df.hidden:
			return NOT_SHOWN
		layouts = self.names.layouts
		tabs = [
			tab
			for tab, layout in (self.tabs.get("layouts") or {}).items()
			if tab not in self.phone_tabs and df.fieldname in layouts[layout]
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
