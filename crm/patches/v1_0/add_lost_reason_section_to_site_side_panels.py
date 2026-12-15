from crm.form_layout.app_layout import get_app_layout
from crm.form_layout.site_layout import get_site_layout, set_site_layout

SECTION = "lost_reason_section"


def execute():
	"""Give each saved Deal and Lead Side Panel the app file's Lost Reason section.

	A record's save used to add the section to the site row when its status was Lost and drop it
	otherwise, so a row has it or not by the last status saved. The page script now hides it by status,
	so every row keeps it: a row without it gets the app file's, at the app file's place. A row that
	then equals the app file is dropped (set_site_layout), so the file draws.
	"""
	for doctype in ("CRM Deal", "CRM Lead"):
		sections = get_site_layout(doctype, "Side Panel")
		if sections:
			sections = with_lost_reason_section(doctype, sections)
			set_site_layout(doctype, "Side Panel", sections, ignore_permissions=True)


def with_lost_reason_section(doctype: str, sections: list) -> list:
	"""`sections` with the app file's Lost Reason section, where the removed save hook put it."""
	if any(section.get("name") == SECTION for section in sections):
		return sections
	shipped = next(s for s in get_app_layout(doctype, "Side Panel") if s.get("name") == SECTION)
	at = 1 if sections[0].get("name") == "contacts_section" else 0
	return [*sections[:at], shipped, *sections[at:]]
