from frappe.model import table_fields

from crm.page_scripts.names import SiteNames

LAYOUT_BREAKS = ("Section Break", "Column Break", "Tab Break", "Fold", "Heading")
SIDE_PANEL = "Side Panel"
NOT_SHOWN = "no tab or panel"
NOTE = "Fields as name:type, grouped by where the page shows them; tabs.activate takes the tab name."
TYPED_OPTIONS = ("Link", *table_fields)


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
