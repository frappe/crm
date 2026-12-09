import frappe


def execute():
	"""Put Customize sidebar in the App menu, right after the site's Settings row.

	`after_migrate` would add it at its hook index, which is not after Settings on a site
	that reordered its menu.
	"""
	settings = frappe.get_single("FCRM Settings")
	rows = settings.dropdown_items
	if not rows or any(row.name1 == "customize_sidebar" for row in rows):
		return

	hook_items = {item["name1"]: item for item in frappe.get_hooks("standard_dropdown_items")}
	# A released site has About at the top level, and `after_migrate`, which moves it into
	# Help, runs after patches. Move it here, or the save fails the submenu check.
	for row in rows:
		if row.is_standard and row.name1 in hook_items:
			row.parent_submenu = hook_items[row.name1].get("parent_submenu") or ""

	after = next((row for row in rows if row.is_standard and row.name1 == "settings"), None)
	settings.append(
		"dropdown_items", hook_items["customize_sidebar"], rows.index(after) + 1 if after else len(rows)
	)
	settings.save()
