import inspect
import json
import re
from unittest.mock import patch

import frappe
from frappe.desk.doctype.custom_sidebar.address import SidebarAddress
from frappe.tests import IntegrationTestCase

from crm.api.customize import ui as api
from crm.api.customize.ui import get_sidebar, get_sidebar_layer, save_sidebar_layer, search_sidebar_doctypes
from crm.fcrm import sidebar
from crm.fcrm.sidebar import SIDEBAR, get_items_for_boot
from crm.patches.v1_0 import add_customize_sidebar_menu_item, add_inbox_to_sidebar_layers

AGENT = "sidebar.agent@example.com"
OTHER_AGENT = "sidebar.other@example.com"
MANAGER = "sidebar.manager@example.com"
OUTSIDER = "sidebar.outsider@example.com"
TODAY = [
	"home",
	"dashboard",
	"inbox",
	"leads",
	"deals",
	"contacts",
	"organizations",
	"notes",
	"tasks",
	"calendar",
	"call_logs",
	"chats",
	"public_views",
	"pinned_views",
]
TODO_KEY = "Link|DocType|ToDo||"
LAYER_KEYS = {"items", "below", "modified", "item_types"}
ROW_KEYS = {"key", "type", "label", "icon", "link_type", "link_to", "child", "collapsible", "keep_closed"}


def make_user(email, *roles):
	if not frappe.db.exists("User", email):
		frappe.get_doc(
			{"doctype": "User", "email": email, "first_name": email.split("@")[0], "send_welcome_email": 0}
		).insert(ignore_permissions=True)
	if roles:
		frappe.get_doc("User", email).add_roles(*roles)
	return email


def keys(items):
	return [item["key"] for item in items]


def by_key(items, key):
	return next(item for item in items if item["key"] == key)


def move_to_top(items, key):
	item = by_key(items, key)
	items.remove(item)
	items.insert(0, item)


def new_section(label):
	return {"type": "Section Break", "label": label, "collapsible": 1, "keep_closed": 0, "added": 1}


def new_doctype_row(doctype, label=None):
	return {
		"type": "Link",
		"link_type": "DocType",
		"link_to": doctype,
		"label": label or doctype,
		"icon": "list",
		"child": 1,
		"added": 1,
	}


def save(layer, state, items):
	return save_sidebar_layer(layer, items, state["modified"], state.get("site_modified"))


def stored_rows(user=None):
	layer = SidebarAddress.of(SIDEBAR).layer(user)
	return layer.sidebar_items if layer else []


def insert_site_layer(rows):
	return frappe.get_doc(
		{"doctype": "Custom Sidebar", "sidebar": SIDEBAR, "user": "", "sidebar_items": rows}
	).insert(ignore_permissions=True)


def duplicate_refusal_pattern(name):
	"""The message of a refused second row for `name`: Frappe refuses it on save and on every write."""
	return rf"<strong>{re.escape(name)}</strong> is on this sidebar more than once"


class TestCRMSidebar(IntegrationTestCase):
	def setUp(self):
		make_user(AGENT, "Sales User")
		make_user(OTHER_AGENT, "Sales User")
		make_user(MANAGER, "Sales User", "Sales Manager")
		make_user(OUTSIDER)
		for name in frappe.get_all("Custom Sidebar", {"sidebar": SIDEBAR}, pluck="name"):
			frappe.delete_doc("Custom Sidebar", name, ignore_permissions=True, force=True)
		self.addCleanup(frappe.set_user, "Administrator")

	def edit_site(self, change):
		"""Save the site layer as the manager, after `change` edits its items."""
		frappe.set_user(MANAGER)
		state = get_sidebar_layer("site")
		items = state["items"]
		change(items)
		return save("site", state, items)

	def edit_user(self, user, change):
		frappe.set_user(user)
		state = get_sidebar_layer("user")
		items = state["items"]
		change(items)
		return save("user", state, items)

	def test_an_untouched_site_draws_todays_sidebar(self):
		frappe.set_user(AGENT)
		items = get_sidebar()
		self.assertEqual(keys(items), TODAY)
		self.assertEqual({item["type"] for item in items[:11]}, {"CRM Page"})
		self.assertEqual({item["type"] for item in items[11:]}, {"View Section"})
		self.assertFalse(frappe.db.exists("Custom Sidebar", {"sidebar": SIDEBAR}))

	def test_the_site_layer_round_trips_as_overrides_and_anchors(self):
		def change(items):
			by_key(items, "leads")["label"] = "Prospects"
			by_key(items, "dashboard")["hidden"] = 1
			move_to_top(items, "calendar")
			items.extend([new_section("Admin"), new_doctype_row("ToDo", "To Dos")])

		state = self.edit_site(change)
		section, todo = state["items"][-2:]
		self.assertEqual(keys(state["items"][:3]), ["calendar", "home", "dashboard"])
		self.assertEqual(by_key(state["items"], "leads")["label"], "Prospects")
		self.assertEqual(by_key(state["items"], "dashboard")["hidden"], 1)
		self.assertEqual((section["type"], section["label"], section["added"]), ("Section Break", "Admin", 1))
		self.assertEqual((todo["key"], todo["child"], todo["added"]), (TODO_KEY, 1, 1))
		self.assertEqual(keys(state["below"]), TODAY)

		frappe.set_user("Administrator")
		rows = {row.key or row.link_to or row.label: row for row in stored_rows()}
		self.assertEqual(set(rows), {"leads", "dashboard", "calendar", "Admin", "ToDo"})
		self.assertEqual(json.loads(rows["leads"].overrides), ["label"])
		self.assertEqual(json.loads(rows["dashboard"].overrides), ["hidden"])
		self.assertEqual(json.loads(rows["calendar"].anchors), [{"before": "home"}])
		self.assertEqual(json.loads(rows["ToDo"].anchors), [{"parent_key": section["key"]}])

		frappe.set_user(AGENT)
		items = get_sidebar()
		self.assertNotIn("dashboard", keys(items))
		self.assertEqual(keys(items)[0], "calendar")
		self.assertEqual(keys(items)[-2:], [section["key"], TODO_KEY])

	def test_a_user_layer_sits_over_the_site_layer_and_follows_later_site_changes(self):
		self.edit_site(lambda items: by_key(items, "deals").update(label="Opportunities"))

		def change(items):
			by_key(items, "leads")["label"] = "Prospects"
			by_key(items, "organizations")["label"] = "Companies"
			by_key(items, "notes")["hidden"] = 1

		self.edit_user(AGENT, change)

		def change_site(items):
			by_key(items, "contacts")["label"] = "People"
			by_key(items, "organizations")["label"] = "Accounts"

		self.edit_site(change_site)

		frappe.set_user(AGENT)
		labels = {item["key"]: item["label"] for item in get_sidebar()}
		self.assertEqual(labels["leads"], "Prospects")
		self.assertEqual(labels["deals"], "Opportunities")
		self.assertEqual(labels["contacts"], "People")
		self.assertEqual(labels["organizations"], "Companies")
		self.assertNotIn("notes", labels)

		frappe.set_user("Administrator")
		self.assertEqual(len(stored_rows(AGENT)), 3)

	def test_a_user_can_show_a_row_the_site_hid(self):
		self.edit_site(lambda items: by_key(items, "tasks").update(hidden=1))

		frappe.set_user(AGENT)
		self.assertNotIn("tasks", keys(get_sidebar()))
		self.assertEqual(by_key(get_sidebar_layer("user")["items"], "tasks")["hidden"], 1)

		self.edit_user(AGENT, lambda items: by_key(items, "tasks").update(hidden=0))
		self.assertIn("tasks", keys(get_sidebar()))

		frappe.set_user(OTHER_AGENT)
		self.assertNotIn("tasks", keys(get_sidebar()))

	def test_a_hidden_section_hides_its_rows(self):
		def change(items):
			items.extend([new_section("Admin"), new_doctype_row("ToDo")])

		state = self.edit_site(change)
		section = state["items"][-2]["key"]
		self.edit_user(AGENT, lambda items: by_key(items, section).update(hidden=1))

		frappe.set_user(AGENT)
		self.assertEqual(keys(get_sidebar()), TODAY)

	def test_a_section_icon_saves_and_follows_the_layers(self):
		def change(items):
			by_key(items, "public_views")["icon"] = "megaphone"
			items.append({**new_section("Sales ops"), "icon": "briefcase"})

		state = self.edit_site(change)
		section = state["items"][-1]["key"]
		self.edit_user(AGENT, lambda items: by_key(items, section).update(icon="target"))

		frappe.set_user(AGENT)
		icons = {item["key"]: item["icon"] for item in get_sidebar()}
		self.assertEqual(icons["public_views"], "megaphone")
		self.assertEqual(icons[section], "target")

		frappe.set_user(OTHER_AGENT)
		self.assertEqual(by_key(get_sidebar(), section)["icon"], "briefcase")

		self.edit_user(AGENT, lambda items: by_key(items, section).update(icon=""))
		frappe.set_user(AGENT)
		self.assertEqual(by_key(get_sidebar(), section)["icon"], "briefcase")

	def test_only_editor_roles_reach_the_site_layer(self):
		frappe.set_user(AGENT)
		with self.assertRaises(frappe.PermissionError):
			get_sidebar_layer("site")
		with self.assertRaises(frappe.PermissionError):
			save_sidebar_layer("site", [], "")

		frappe.set_user(MANAGER)
		self.assertEqual(keys(get_sidebar_layer("site")["items"]), TODAY)

		frappe.set_user(OUTSIDER)
		with self.assertRaises(frappe.PermissionError):
			get_sidebar()

	def test_a_user_touches_only_their_own_layer(self):
		self.edit_user(AGENT, lambda items: by_key(items, "leads").update(label="Prospects"))

		frappe.set_user(OTHER_AGENT)
		self.assertEqual(by_key(get_sidebar(), "leads")["label"], "Leads")
		self.assertEqual(get_sidebar_layer("user")["modified"], "")
		self.edit_user(OTHER_AGENT, lambda items: by_key(items, "deals").update(label="Pipeline"))

		frappe.set_user(AGENT)
		labels = {item["key"]: item["label"] for item in get_sidebar()}
		self.assertEqual((labels["leads"], labels["deals"]), ("Prospects", "Deals"))

		frappe.set_user("Administrator")
		layer = SidebarAddress.of(SIDEBAR).layer(AGENT)
		self.assertFalse(frappe.has_permission("Custom Sidebar", "read", doc=layer, user=OTHER_AGENT))
		self.assertTrue(frappe.has_permission("Custom Sidebar", "read", doc=layer, user=AGENT))

	def test_a_stale_site_save_is_refused(self):
		frappe.set_user(MANAGER)
		opened = get_sidebar_layer("site")
		self.edit_site(lambda items: by_key(items, "leads").update(label="Prospects"))

		frappe.set_user(MANAGER)
		with self.assertRaises(frappe.TimestampMismatchError):
			save("site", opened, opened["items"])

	def test_a_stale_user_save_is_refused(self):
		frappe.set_user(AGENT)
		opened = get_sidebar_layer("user")
		self.edit_user(AGENT, lambda items: by_key(items, "leads").update(label="Prospects"))

		frappe.set_user(AGENT)
		with self.assertRaises(frappe.TimestampMismatchError):
			save("user", opened, opened["items"])

	def test_a_user_save_over_a_changed_site_layer_is_refused(self):
		frappe.set_user(AGENT)
		opened = get_sidebar_layer("user")
		self.edit_site(lambda items: by_key(items, "deals").update(label="Opportunities"))

		frappe.set_user(AGENT)
		with self.assertRaises(frappe.TimestampMismatchError):
			save("user", opened, opened["items"])

	def test_a_built_in_page_doctype_is_refused(self):
		with self.assertRaisesRegex(frappe.ValidationError, "Leads already opens CRM Lead"):
			self.edit_site(lambda items: items.extend([new_section("Ops"), new_doctype_row("CRM Lead")]))

	def test_the_same_doctype_twice_is_refused(self):
		row = {"item_type": "DocType", "link_to": "ToDo", "label": "ToDo", "added": 1}
		with self.assertRaisesRegex(frappe.ValidationError, duplicate_refusal_pattern("ToDo")):
			insert_site_layer([row, {**row, "label": "Again"}])

	def test_one_doctype_twice_with_other_filters_is_refused(self):
		"""Frappe counts these as two items; CRM's hook still allows one row per added DocType."""
		row = {"item_type": "DocType", "link_to": "ToDo", "label": "ToDo", "added": 1}
		with self.assertRaisesRegex(frappe.ValidationError, "ToDo is already in the sidebar"):
			insert_site_layer([row, {**row, "label": "Open", "filters": '{"status": "Open"}'}])

	def test_a_row_in_a_view_section_is_refused(self):
		row = {
			"item_type": "DocType",
			"link_to": "ToDo",
			"label": "ToDo",
			"added": 1,
			"child": 1,
			"anchors": json.dumps([{"parent_key": "public_views"}]),
		}
		with self.assertRaisesRegex(frappe.ValidationError, "cannot go in Public Views"):
			insert_site_layer([row])

	def test_a_doctype_sent_twice_is_refused(self):
		with self.assertRaisesRegex(frappe.ValidationError, duplicate_refusal_pattern("ToDo")):
			self.edit_site(
				lambda items: items.extend(
					[new_section("Ops"), new_doctype_row("ToDo"), new_doctype_row("ToDo")]
				)
			)

	def test_a_user_cannot_add_a_doctype_the_site_added(self):
		self.edit_site(lambda items: items.extend([new_section("Ops"), new_doctype_row("ToDo")]))
		with self.assertRaisesRegex(frappe.ValidationError, duplicate_refusal_pattern("ToDo")):
			self.edit_user(AGENT, lambda items: items.append(new_doctype_row("ToDo", "Mine")))

	def test_a_row_sent_into_a_view_section_is_refused(self):
		def place_after_public_views(items):
			index = next(i for i, item in enumerate(items) if item["key"] == "public_views")
			items.insert(index + 1, new_doctype_row("ToDo"))

		with self.assertRaisesRegex(frappe.ValidationError, "cannot go in Public Views"):
			self.edit_site(place_after_public_views)

	def test_a_moved_section_keeps_its_place(self):
		def chats_last(items):
			items.append(items.pop(next(i for i, item in enumerate(items) if item["key"] == "chats")))

		saved = self.edit_site(chats_last)
		self.assertEqual(keys(saved["items"])[-3:], ["public_views", "pinned_views", "chats"])
		frappe.set_user(AGENT)
		self.assertEqual(keys(get_sidebar())[-3:], ["public_views", "pinned_views", "chats"])

	def test_a_section_a_user_moved_keeps_its_place(self):
		def chats_below_public(items):
			chats = items.pop(next(i for i, item in enumerate(items) if item["key"] == "chats"))
			at = next(i for i, item in enumerate(items) if item["key"] == "pinned_views")
			items.insert(at, chats)

		saved = self.edit_user(AGENT, chats_below_public)
		self.assertEqual(keys(saved["items"])[-3:], ["public_views", "chats", "pinned_views"])
		frappe.set_user(AGENT)
		self.assertEqual(keys(get_sidebar())[-3:], ["public_views", "chats", "pinned_views"])

	def test_a_moved_view_section_keeps_its_place(self):
		def pinned_first(items):
			at = next(i for i, item in enumerate(items) if item["key"] == "public_views")
			items.insert(
				at, items.pop(next(i for i, item in enumerate(items) if item["key"] == "pinned_views"))
			)

		self.edit_site(pinned_first)
		frappe.set_user(AGENT)
		self.assertEqual(keys(get_sidebar())[-3:], ["chats", "pinned_views", "public_views"])

	def test_two_sections_with_one_label_are_refused(self):
		with self.assertRaisesRegex(frappe.ValidationError, duplicate_refusal_pattern("Ops")):
			self.edit_site(lambda items: items.extend([new_section("Ops"), new_section("Ops")]))

	def test_a_built_in_doctype_row_stored_before_still_saves(self):
		row = {"item_type": "DocType", "link_to": "Data Import", "label": "Imports", "added": 1}
		layer = insert_site_layer([row])
		with patch.dict(sidebar.BUILT_IN_DOCTYPES, {"Data Import": "Imports"}):
			layer.sidebar_items[0].label = "Data Imports"
			layer.save(ignore_permissions=True)
		self.assertEqual(stored_rows()[0].label, "Data Imports")

	def test_a_layer_holds_at_most_fifty_rows(self):
		def add_sections(count):
			return lambda items: items.extend(new_section(f"Section {index}") for index in range(count))

		with self.assertRaisesRegex(frappe.ValidationError, "at most 50 rows"):
			self.edit_site(add_sections(51))

		self.edit_site(add_sections(50))
		frappe.set_user("Administrator")
		self.assertEqual(len(stored_rows()), 50)

	def test_the_site_layer_marks_rows_its_editor_cannot_read(self):
		frappe.set_user("Administrator")
		state = get_sidebar_layer("site")
		save("site", state, [*state["items"], new_section("Admin"), new_doctype_row("Error Log")])

		frappe.set_user(MANAGER)
		items = get_sidebar_layer("site")["items"]
		self.assertEqual(by_key(items, "Link|DocType|Error Log||")["no_access"], 1)
		self.assertEqual(
			[item["key"] for item in items if item.get("no_access")], ["Link|DocType|Error Log||"]
		)
		self.assertNotIn("Link|DocType|Error Log||", keys(get_sidebar()))

	def test_a_private_workspace_stays_out_of_the_crm_sidebar(self):
		frappe.set_user(AGENT)
		page = frappe.get_doc(
			{
				"doctype": "Workspace",
				"title": "Sidebar Test Page",
				"label": f"Sidebar Test Page-{AGENT}",
				"module": "FCRM",
				"public": 0,
				"for_user": AGENT,
				"content": "[]",
			}
		).insert(ignore_permissions=True)

		state = get_sidebar_layer("user")
		for items in (get_sidebar(), state["items"], state["below"]):
			self.assertNotIn(page.name, [item["link_to"] for item in items])
			self.assertNotIn("Workspace", [item["link_type"] for item in items])

		row = {"type": "Link", "link_type": "Workspace", "link_to": page.name, "label": "Mine", "added": 1}
		with self.assertRaisesRegex(frappe.ValidationError, "cannot be added to this sidebar"):
			save("user", state, [*state["items"], row])

	def test_the_boot_waits_for_the_sidebar_record(self):
		frappe.set_user(AGENT)
		self.assertEqual(get_items_for_boot(), get_sidebar())

		# The class rolls back only at its end, so the record comes back here.
		frappe.db.savepoint("without_sidebar")
		self.addCleanup(frappe.db.rollback, save_point="without_sidebar")
		frappe.db.delete("Sidebar", {"name": SIDEBAR})
		self.assertIsNone(get_items_for_boot())


class TestSidebarApiContracts(IntegrationTestCase):
	def assert_whitelisted(self, method, http_method, args):
		self.assertIn(method, frappe.whitelisted)
		self.assertIn(http_method, frappe.allowed_http_methods_for_whitelisted_func[method])
		self.assertEqual(method.__module__, "crm.api.customize.ui")
		self.assertEqual(list(inspect.signature(method).parameters), args)

	def assert_layer(self, state, layer):
		expected = LAYER_KEYS | ({"site_modified"} if layer == "user" else set())
		self.assertEqual(set(state), expected)
		self.assertIsInstance(state["modified"], str)
		self.assertIsInstance(state["item_types"], list)
		for item in state["items"] + state["below"]:
			self.assertLessEqual(ROW_KEYS | {"hidden", "added"}, set(item))

	def test_get_sidebar(self):
		self.assert_whitelisted(api.get_sidebar, "GET", [])
		items = get_sidebar()
		self.assertIsInstance(items, list)
		for item in items:
			self.assertLessEqual(ROW_KEYS, set(item))

	def test_get_sidebar_layer(self):
		self.assert_whitelisted(api.get_sidebar_layer, "GET", ["layer"])
		self.assert_layer(get_sidebar_layer(), "user")
		self.assert_layer(get_sidebar_layer("site"), "site")

	def test_save_sidebar_layer(self):
		self.assert_whitelisted(
			api.save_sidebar_layer, "POST", ["layer", "items", "modified", "site_modified"]
		)
		state = get_sidebar_layer("site")
		self.assert_layer(save("site", state, state["items"]), "site")
		state = get_sidebar_layer("user")
		self.assert_layer(save("user", state, state["items"]), "user")

	def test_search_sidebar_doctypes(self):
		self.assert_whitelisted(api.search_sidebar_doctypes, "GET", ["txt"])
		names = search_sidebar_doctypes("ToDo")
		self.assertIn("ToDo", names)
		self.assertTrue(all(isinstance(name, str) for name in names))
		self.assertLessEqual(len(search_sidebar_doctypes()), 20)


class TestCustomizeSidebarPatch(IntegrationTestCase):
	def test_the_menu_item_lands_after_settings(self):
		# A site from before the item, whose admin moved Settings to the end of the menu.
		table = {"parenttype": "FCRM Settings", "parentfield": "dropdown_items"}
		frappe.db.delete("CRM Dropdown Item", {**table, "name1": "customize_sidebar"})
		last = max(frappe.get_all("CRM Dropdown Item", filters=table, pluck="idx"))
		frappe.db.set_value("CRM Dropdown Item", {**table, "name1": "settings"}, "idx", last + 1)

		add_customize_sidebar_menu_item.execute()
		names = [row.name1 for row in frappe.get_single("FCRM Settings").dropdown_items]
		self.assertEqual(names[-2:], ["settings", "customize_sidebar"])

		add_customize_sidebar_menu_item.execute()
		names = [row.name1 for row in frappe.get_single("FCRM Settings").dropdown_items]
		self.assertEqual(names.count("customize_sidebar"), 1)

	def test_the_patch_migrates_a_menu_from_before_help(self):
		# A released site: About sits at the top level, and after_migrate has not moved it into Help yet.
		# It also keeps a built-in row that the hook dropped since.
		settings = frappe.get_single("FCRM Settings")
		settings.append("dropdown_items", {"name1": "logout", "label": "Log out", "is_standard": 1})
		settings.save()
		table = {"parenttype": "FCRM Settings", "parentfield": "dropdown_items"}
		frappe.db.delete("CRM Dropdown Item", {**table, "name1": "customize_sidebar"})
		frappe.db.set_value("CRM Dropdown Item", {**table, "parent_submenu": "help"}, "parent_submenu", "")

		add_customize_sidebar_menu_item.execute()
		rows = {row.name1: row for row in frappe.get_single("FCRM Settings").dropdown_items}
		self.assertIn("customize_sidebar", rows)
		self.assertEqual(rows["about"].parent_submenu, "help")
		self.assertEqual(rows["documentation"].parent_submenu, "help")
		self.assertFalse(rows["logout"].parent_submenu)


class TestInboxSidebarPatch(IntegrationTestCase):
	def setUp(self):
		make_user(AGENT, "Sales User")
		make_user(MANAGER, "Sales User", "Sales Manager")
		for name in frappe.get_all("Custom Sidebar", {"sidebar": SIDEBAR}, pluck="name"):
			frappe.delete_doc("Custom Sidebar", name, ignore_permissions=True, force=True)
		self.addCleanup(frappe.set_user, "Administrator")

	def save_before_inbox(self, layer, user, change):
		"""Save a layer as its editor did on a site from before the Inbox row."""
		inbox = frappe.db.get_value("Sidebar Item", {"parent": SIDEBAR, "key": "inbox"}, "*")
		frappe.db.delete("Sidebar Item", {"name": inbox.name})
		frappe.clear_document_cache("Sidebar", SIDEBAR)
		frappe.set_user(user)
		state = get_sidebar_layer(layer)
		self.assertNotIn("inbox", keys(state["items"]))
		change(state["items"])
		save(layer, state, state["items"])
		frappe.set_user("Administrator")
		frappe.get_doc({**inbox, "doctype": "Sidebar Item"}).db_insert()
		frappe.clear_document_cache("Sidebar", SIDEBAR)

	def test_inbox_follows_a_moved_dashboard(self):
		self.save_before_inbox("site", MANAGER, lambda items: move_to_top(items, "dashboard"))
		frappe.set_user(AGENT)
		self.assertEqual(keys(get_sidebar())[:3], ["dashboard", "home", "inbox"])

		frappe.set_user("Administrator")
		add_inbox_to_sidebar_layers.execute()
		add_inbox_to_sidebar_layers.execute()
		frappe.set_user(AGENT)
		self.assertEqual(keys(get_sidebar())[:3], ["dashboard", "inbox", "home"])

	def test_inbox_is_first_when_dashboard_is_hidden(self):
		self.save_before_inbox("user", AGENT, lambda items: by_key(items, "dashboard").update(hidden=1))
		add_inbox_to_sidebar_layers.execute()
		# the user's layer was rewritten as its owner, then the patch's user came back
		self.assertEqual(frappe.session.user, "Administrator")
		frappe.set_user(AGENT)
		self.assertEqual(keys(get_sidebar())[:2], ["inbox", "home"])

	def test_a_layer_that_placed_inbox_keeps_it(self):
		def inbox_last_of_pages(items):
			inbox = by_key(items, "inbox")
			items.remove(inbox)
			items.insert(keys(items).index("call_logs") + 1, inbox)

		frappe.set_user(MANAGER)
		state = get_sidebar_layer("site")
		inbox_last_of_pages(state["items"])
		save("site", state, state["items"])
		frappe.set_user("Administrator")
		add_inbox_to_sidebar_layers.execute()
		frappe.set_user(AGENT)
		self.assertEqual(keys(get_sidebar())[9:11], ["call_logs", "inbox"])

	def test_inbox_already_after_dashboard_is_not_rewritten(self):
		items = [{"key": "dashboard"}, {"key": "inbox"}, {"key": "home"}]
		self.assertFalse(add_inbox_to_sidebar_layers.place_inbox(items))
		self.assertEqual(keys(items), ["dashboard", "inbox", "home"])

	def test_a_layer_that_fails_to_save_does_not_stop_the_patch(self):
		self.save_before_inbox("user", AGENT, lambda items: move_to_top(items, "dashboard"))
		with patch.object(add_inbox_to_sidebar_layers, "write_layer", side_effect=frappe.ValidationError):
			add_inbox_to_sidebar_layers.execute()
		self.assertEqual(frappe.session.user, "Administrator")
