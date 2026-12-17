import frappe
from frappe.tests import IntegrationTestCase

from crm.api.customize.ui import get_sidebar, get_sidebar_layer
from crm.fcrm.sidebar import SIDEBAR
from crm.tests.test_sidebar import (
	AGENT,
	MANAGER,
	OTHER_AGENT,
	TODAY,
	by_key,
	duplicate_refusal_pattern,
	insert_site_layer,
	keys,
	make_user,
	new_section,
	save,
)


def make_view(label, dt="CRM Lead", public=0, user="", is_standard=0):
	return frappe.get_doc(
		{
			"doctype": "CRM View Settings",
			"label": label,
			"dt": dt,
			"type": "list",
			"public": public,
			"user": user,
			"is_standard": is_standard,
		}
	).insert(ignore_permissions=True)


def view_key(view):
	return f"View|CRM View Settings|{view.name}||"


def new_view_row(view, child=0):
	return {
		"type": "View",
		"link_type": "CRM View Settings",
		"link_to": str(view.name),
		"label": view.label,
		"child": child,
		"added": 1,
	}


class TestSidebarViewItems(IntegrationTestCase):
	def setUp(self):
		make_user(AGENT, "Sales User")
		make_user(OTHER_AGENT, "Sales User")
		make_user(MANAGER, "Sales User", "Sales Manager")
		for name in frappe.get_all("Custom Sidebar", {"sidebar": SIDEBAR}, pluck="name"):
			frappe.delete_doc("Custom Sidebar", name, ignore_permissions=True, force=True)
		self.public_view = make_view("Hot leads", public=1)
		self.agent_view = make_view("My leads", user=AGENT)
		self.addCleanup(frappe.set_user, "Administrator")

	def edit(self, layer, user, change):
		frappe.set_user(user)
		state = get_sidebar_layer(layer)
		items = state["items"]
		change(items)
		return save(layer, state, items)

	def test_everyone_adds_a_public_view(self):
		self.edit("site", MANAGER, lambda items: items.insert(2, new_view_row(self.public_view)))

		frappe.set_user(AGENT)
		row = by_key(get_sidebar(), view_key(self.public_view))
		self.assertEqual((row["type"], row["link_type"]), ("View", "CRM View Settings"))
		self.assertEqual(row["link_to"], str(self.public_view.name))
		self.assertEqual(keys(get_sidebar())[2], view_key(self.public_view))

	def test_everyone_refuses_a_private_view(self):
		manager_view = make_view("Manager's leads", user=MANAGER)
		with self.assertRaisesRegex(frappe.ValidationError, "Only public views can be added for everyone"):
			self.edit("site", MANAGER, lambda items: items.append(new_view_row(manager_view)))

	def test_just_me_adds_the_users_own_view(self):
		self.edit("user", AGENT, lambda items: items.append(new_view_row(self.agent_view)))

		self.assertIn(view_key(self.agent_view), keys(get_sidebar()))
		frappe.set_user(OTHER_AGENT)
		self.assertNotIn(view_key(self.agent_view), keys(get_sidebar()))

	def test_just_me_adds_a_public_view(self):
		self.edit("user", AGENT, lambda items: items.append(new_view_row(self.public_view)))
		self.assertIn(view_key(self.public_view), keys(get_sidebar()))

	def test_just_me_refuses_another_users_private_view(self):
		with self.assertRaisesRegex(frappe.ValidationError, "another user's private view"):
			self.edit("user", OTHER_AGENT, lambda items: items.append(new_view_row(self.agent_view)))

	def test_a_standard_view_is_refused(self):
		standard = make_view("Leads", public=1, is_standard=1)
		with self.assertRaisesRegex(frappe.ValidationError, "no longer exists"):
			self.edit("site", MANAGER, lambda items: items.append(new_view_row(standard)))

	def test_the_same_view_twice_is_refused(self):
		row = new_view_row(self.public_view)
		with self.assertRaisesRegex(frappe.ValidationError, duplicate_refusal_pattern("Hot leads")):
			self.edit("site", MANAGER, lambda items: items.extend([row, {**row, "label": "Again"}]))

	def test_a_user_cannot_add_a_view_the_site_added(self):
		self.edit("site", MANAGER, lambda items: items.append(new_view_row(self.public_view)))
		with self.assertRaisesRegex(frappe.ValidationError, duplicate_refusal_pattern("Hot leads")):
			self.edit("user", AGENT, lambda items: items.append(new_view_row(self.public_view)))

	def test_the_same_view_twice_in_one_layer_is_refused_on_write(self):
		row = {
			"item_type": "View",
			"link_doctype": "CRM View Settings",
			"link_to": str(self.public_view.name),
			"label": "Hot leads",
			"added": 1,
		}
		with self.assertRaisesRegex(frappe.ValidationError, duplicate_refusal_pattern("Hot leads")):
			insert_site_layer([row, {**row, "label": "Again"}])

	def test_a_view_of_another_view_doctype_is_refused(self):
		row = {"item_type": "View", "link_doctype": "Role", "link_to": "Guest", "label": "Roles", "added": 1}
		with self.assertRaisesRegex(frappe.ValidationError, "no longer exists"):
			insert_site_layer([row])

	def test_a_view_in_a_section_shows_under_it(self):
		self.edit(
			"site",
			MANAGER,
			lambda items: items.extend([new_section("Pipeline"), new_view_row(self.public_view, child=1)]),
		)
		frappe.set_user(AGENT)
		items = get_sidebar()
		self.assertEqual(by_key(items, view_key(self.public_view))["child"], 1)
		self.assertEqual(keys(items)[-1], view_key(self.public_view))

	def test_a_deleted_view_hides_its_item(self):
		self.edit("site", MANAGER, lambda items: items.append(new_view_row(self.public_view)))
		frappe.set_user("Administrator")
		frappe.delete_doc("CRM View Settings", self.public_view.name, ignore_permissions=True)

		frappe.set_user(AGENT)
		self.assertEqual(keys(get_sidebar()), TODAY)
		frappe.set_user(MANAGER)
		row = by_key(get_sidebar_layer("site")["items"], view_key(self.public_view))
		self.assertEqual(row["no_access"], 1)

	def test_a_view_that_turns_private_hides_its_item_from_others(self):
		self.edit("site", MANAGER, lambda items: items.append(new_view_row(self.public_view)))
		frappe.db.set_value("CRM View Settings", self.public_view.name, {"public": 0, "user": MANAGER})

		frappe.set_user(AGENT)
		self.assertEqual(keys(get_sidebar()), TODAY)
		frappe.set_user(MANAGER)
		self.assertIn(view_key(self.public_view), keys(get_sidebar()))

	def test_a_view_of_an_unreadable_doctype_hides_its_item(self):
		error_logs = make_view("Errors", dt="Error Log", public=1)
		self.edit("site", MANAGER, lambda items: items.append(new_view_row(error_logs)))

		frappe.set_user(AGENT)
		self.assertNotIn(view_key(error_logs), keys(get_sidebar()))
		frappe.set_user("Administrator")
		self.assertIn(view_key(error_logs), keys(get_sidebar()))

	def test_a_view_stored_before_still_saves_once_private(self):
		self.edit("site", MANAGER, lambda items: items.append(new_view_row(self.public_view)))
		frappe.db.set_value("CRM View Settings", self.public_view.name, {"public": 0, "user": MANAGER})
		self.edit("site", MANAGER, lambda items: items.append(new_section("Later")))

		frappe.set_user(MANAGER)
		self.assertIn("Later", [item["label"] for item in get_sidebar_layer("site")["items"]])

	def test_a_view_row_is_checked_even_when_a_stored_row_shares_its_link_to(self):
		layer = insert_site_layer([{"item_type": "DocType", "link_to": "ToDo", "label": "ToDo", "added": 1}])
		layer.append(
			"sidebar_items",
			{"item_type": "View", "link_doctype": "Role", "link_to": "ToDo", "label": "Roles", "added": 1},
		)
		with self.assertRaisesRegex(frappe.ValidationError, "no longer exists"):
			layer.save(ignore_permissions=True)

	def test_a_users_layer_marks_a_deleted_view(self):
		self.edit("user", AGENT, lambda items: items.append(new_view_row(self.agent_view)))
		frappe.set_user("Administrator")
		frappe.delete_doc("CRM View Settings", self.agent_view.name, ignore_permissions=True)

		frappe.set_user(AGENT)
		self.assertEqual(
			by_key(get_sidebar_layer("user")["items"], view_key(self.agent_view))["no_access"], 1
		)
		self.assertEqual(keys(get_sidebar()), TODAY)


class TestSidebarPublicViewRule(IntegrationTestCase):
	"""The sidebar sees a saved view by the rule `get_views` uses: `public`, or the user's own."""

	def setUp(self):
		make_user(AGENT, "Sales User")
		make_user(OTHER_AGENT, "Sales User")
		make_user(MANAGER, "Sales User", "Sales Manager")
		for name in frappe.get_all("Custom Sidebar", {"sidebar": SIDEBAR}, pluck="name"):
			frappe.delete_doc("Custom Sidebar", name, ignore_permissions=True, force=True)
		self.addCleanup(frappe.set_user, "Administrator")

	def add_for_everyone(self, view):
		frappe.set_user(MANAGER)
		state = get_sidebar_layer("site")
		save("site", state, [*state["items"], new_view_row(view)])

	def test_a_public_view_that_names_a_user_is_everyones(self):
		team_view = make_view("Team leads", public=1, user=AGENT)
		self.add_for_everyone(team_view)

		frappe.set_user(OTHER_AGENT)
		self.assertIn(view_key(team_view), keys(get_sidebar()))

	def test_just_me_adds_a_public_view_that_names_another_user(self):
		team_view = make_view("Team leads", public=1, user=AGENT)
		frappe.set_user(OTHER_AGENT)
		state = get_sidebar_layer("user")
		save("user", state, [*state["items"], new_view_row(team_view)])
		self.assertIn(view_key(team_view), keys(get_sidebar()))

	def test_a_view_with_no_user_that_is_not_public_is_no_ones(self):
		orphan = make_view("Orphan leads")
		with self.assertRaisesRegex(frappe.ValidationError, "Only public views can be added for everyone"):
			self.add_for_everyone(orphan)
