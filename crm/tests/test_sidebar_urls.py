import frappe
from frappe.tests import IntegrationTestCase

from crm.api.sidebar import get_sidebar, get_sidebar_layer
from crm.fcrm.sidebar import SIDEBAR, is_safe_url
from crm.tests.test_sidebar import (
	AGENT,
	MANAGER,
	OTHER_AGENT,
	by_key,
	duplicate_refusal_pattern,
	insert_site_layer,
	keys,
	make_user,
	new_section,
	save,
)

REFUSAL = "must open a web address"


def url_key(url):
	return f"Link|URL||{url}|"


def new_url_row(url, label="Reports", open_in_new_tab=0, child=0):
	return {
		"type": "Link",
		"link_type": "URL",
		"url": url,
		"label": label,
		"icon": "chart-line",
		"open_in_new_tab": open_in_new_tab,
		"child": child,
		"added": 1,
	}


class TestSidebarURLItems(IntegrationTestCase):
	def setUp(self):
		make_user(AGENT, "Sales User")
		make_user(OTHER_AGENT, "Sales User")
		make_user(MANAGER, "Sales User", "Sales Manager")
		for name in frappe.get_all("Custom Sidebar", {"sidebar": SIDEBAR}, pluck="name"):
			frappe.delete_doc("Custom Sidebar", name, ignore_permissions=True, force=True)
		self.addCleanup(frappe.set_user, "Administrator")

	def edit(self, layer, user, change):
		frappe.set_user(user)
		state = get_sidebar_layer(layer)
		items = state["items"]
		change(items)
		return save(layer, state, items)

	def test_the_add_menu_offers_links(self):
		frappe.set_user(MANAGER)
		self.assertIn("URL", get_sidebar_layer("site")["item_types"])
		self.assertIn("URL", get_sidebar_layer("user")["item_types"])

	def test_everyone_adds_a_link_to_another_apps_page(self):
		row = new_url_row("/team-performance", open_in_new_tab=1)
		self.edit("site", MANAGER, lambda items: items.insert(2, row))

		frappe.set_user(AGENT)
		items = get_sidebar()
		item = by_key(items, url_key("/team-performance"))
		self.assertEqual((item["type"], item["link_type"]), ("Link", "URL"))
		self.assertEqual((item["url"], item["open_in_new_tab"]), ("/team-performance", 1))
		self.assertEqual((item["label"], item["icon"]), ("Reports", "chart-line"))
		self.assertEqual(keys(items)[2], url_key("/team-performance"))

	def test_just_me_adds_a_web_address(self):
		url = "https://example.com/handbook"
		self.edit("user", AGENT, lambda items: items.append(new_url_row(url, "Handbook")))

		self.assertIn(url_key(url), keys(get_sidebar()))
		frappe.set_user(OTHER_AGENT)
		self.assertNotIn(url_key(url), keys(get_sidebar()))

	def test_a_link_in_a_section_shows_under_it(self):
		self.edit(
			"site",
			MANAGER,
			lambda items: items.extend([new_section("Reports"), new_url_row("/app/query-report", child=1)]),
		)
		frappe.set_user(AGENT)
		items = get_sidebar()
		self.assertEqual(by_key(items, url_key("/app/query-report"))["child"], 1)
		self.assertEqual(keys(items)[-1], url_key("/app/query-report"))

	def test_a_user_hides_and_renames_a_link_the_site_added(self):
		self.edit("site", MANAGER, lambda items: items.append(new_url_row("/team-performance")))

		def change(items):
			by_key(items, url_key("/team-performance"))["label"] = "My reports"

		self.edit("user", AGENT, change)
		self.assertEqual(by_key(get_sidebar(), url_key("/team-performance"))["label"], "My reports")

		def hide(items):
			by_key(items, url_key("/team-performance"))["hidden"] = 1

		self.edit("user", AGENT, hide)
		self.assertNotIn(url_key("/team-performance"), keys(get_sidebar()))
		frappe.set_user(OTHER_AGENT)
		self.assertIn(url_key("/team-performance"), keys(get_sidebar()))

	def test_an_own_link_can_change_its_address(self):
		self.edit("user", AGENT, lambda items: items.append(new_url_row("/old")))

		def change(items):
			by_key(items, url_key("/old"))["url"] = "/new"

		self.edit("user", AGENT, change)
		self.assertIn(url_key("/new"), keys(get_sidebar()))
		self.assertNotIn(url_key("/old"), keys(get_sidebar()))

	def test_a_link_that_runs_code_or_leaves_by_a_bare_host_is_refused(self):
		for url in ("javascript:alert(1)", "//example.com", "/\\example.com", "data:text/html,hi"):
			with self.subTest(url=url), self.assertRaisesRegex(frappe.ValidationError, REFUSAL):
				self.edit("site", MANAGER, lambda items, url=url: items.append(new_url_row(url)))

	def test_a_bad_link_is_refused_on_write(self):
		row = {"item_type": "URL", "url": "javascript:alert(1)", "label": "Reports", "added": 1}
		with self.assertRaisesRegex(frappe.ValidationError, REFUSAL):
			insert_site_layer([row])

	def test_the_same_link_twice_is_refused(self):
		row = new_url_row("/team-performance")
		with self.assertRaisesRegex(frappe.ValidationError, duplicate_refusal_pattern("Reports")):
			self.edit("site", MANAGER, lambda items: items.extend([row, dict(row)]))

	def test_is_safe_url(self):
		for url in ("https://example.com", "HTTP://example.com/a?b=1", "/team-performance", "/app/todo", "/"):
			self.assertTrue(is_safe_url(url), url)
		for url in (None, "", " /x", "https://", "https:///x", "mailto:a@b.c", "/a b", "vbscript:x"):
			self.assertFalse(is_safe_url(url), url)
