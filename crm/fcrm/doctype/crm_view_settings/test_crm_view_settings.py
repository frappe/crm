# Copyright (c) 2023, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

import json

import frappe
from frappe.cache_manager import clear_defaults_cache
from frappe.tests import IntegrationTestCase

from crm.api import lists as list_api
from crm.api.lists import get_views
from crm.api.lists.views import get_default_view_key, get_visibility_filters
from crm.fcrm.doctype.crm_view_settings.crm_view_settings import (
	create,
	create_or_update_standard_view,
	set_as_default,
	update,
)
from crm.tests.test_sidebar import AGENT, MANAGER, OTHER_AGENT, make_user
from crm.tests.test_sidebar_views import make_view

GROUPING = {"fields": ["status"], "aggregates": [{"function": "count"}], "showTotals": True}


def stored_grouping(name):
	value = frappe.db.get_value("CRM View Settings", name, "group_by_settings")
	return json.loads(value) if value else None


class TestCRMViewSettings(IntegrationTestCase):
	def setUp(self):
		frappe.set_user("Administrator")
		frappe.db.delete("CRM View Settings", {"user": "Administrator"})

	def tearDown(self):
		frappe.db.rollback()

	def test_standard_view_saves_and_clears_grouping(self):
		view = {"type": "list", "doctype": "CRM Lead", "group_by_settings": GROUPING}
		grouped = create_or_update_standard_view(view)
		self.assertEqual(stored_grouping(grouped.name), GROUPING)

		cleared = create_or_update_standard_view({**view, "group_by_settings": None})
		self.assertEqual(cleared.name, grouped.name)
		self.assertIsNone(stored_grouping(cleared.name))

	def test_saved_view_create_and_update_store_grouping(self):
		view = {
			"label": "Grouped Leads",
			"type": "list",
			"doctype": "CRM Lead",
			"group_by_settings": GROUPING,
		}
		doc = create(view)
		self.assertEqual(stored_grouping(doc.name), GROUPING)

		# the view dialog sends the stored JSON text back when editing
		update({**view, "name": doc.name, "group_by_settings": json.dumps(GROUPING)})
		self.assertEqual(stored_grouping(doc.name), GROUPING)

		update({**view, "name": doc.name, "group_by_settings": None})
		self.assertIsNone(stored_grouping(doc.name))


class TestViewVisibility(IntegrationTestCase):
	"""`get_views` and the list view API see a saved view by one rule: `public`, or the user's own."""

	def setUp(self):
		make_user(AGENT, "Sales User")
		make_user(OTHER_AGENT, "Sales User")
		self.addCleanup(frappe.set_user, "Administrator")
		self.team_view = make_view("Team leads", public=1, user=AGENT)
		self.agent_view = make_view("Agent leads", user=AGENT)
		self.own_view = make_view("Own leads", user=OTHER_AGENT)
		self.orphan = make_view("Orphan leads")
		frappe.set_user(OTHER_AGENT)

	def test_get_views_lists_public_and_own_views(self):
		names = {view.name for view in get_views("CRM Lead")}
		self.assertTrue({self.team_view.name, self.own_view.name} <= names)
		self.assertFalse({self.agent_view.name, self.orphan.name} & names)

	def test_list_view_opens_public_and_own_views(self):
		for view in (self.team_view, self.own_view):
			self.assertEqual(
				list_api.get_list_view("CRM Lead", view_name=view.name)["view"]["name"], view.name
			)
		for view in (self.agent_view, self.orphan):
			with self.assertRaises(frappe.PermissionError):
				list_api.get_list_view("CRM Lead", view_name=view.name)

	def test_no_user_sees_public_views_only(self):
		for user in ("", None):
			self.assertEqual(get_visibility_filters(user), {"public": 1})


def default_view_names(doctype="CRM Lead"):
	"""The caller's default views as `get_views` reports them."""
	return {view.name for view in get_views(doctype) if view.is_default}


class TestDefaultView(IntegrationTestCase):
	""" "Set As Default" is the caller's own choice: it never changes what another user opens."""

	def setUp(self):
		make_user(AGENT, "Sales User")
		make_user(OTHER_AGENT, "Sales User")
		self.addCleanup(frappe.set_user, "Administrator")
		self.team_view = make_view("Team leads", public=1)
		self.own_view = make_view("Own leads", user=AGENT)
		self.other_view = make_view("Other leads", user=OTHER_AGENT)
		self.site_default = make_view("List", is_standard=1)
		frappe.set_user(AGENT)

	def tearDown(self):
		frappe.db.rollback()
		clear_defaults_cache()

	def test_public_view_is_default_for_the_caller_only(self):
		set_as_default(name=self.team_view.name)

		self.assertEqual(default_view_names(), {self.team_view.name})
		self.assertEqual(frappe.db.get_value("CRM View Settings", self.team_view.name, "is_default"), 0)
		frappe.set_user(OTHER_AGENT)
		self.assertEqual(default_view_names(), set())

	def test_two_users_keep_their_own_defaults(self):
		set_as_default(name=self.team_view.name)
		frappe.set_user(OTHER_AGENT)
		set_as_default(name=self.other_view.name)

		self.assertEqual(default_view_names(), {self.other_view.name})
		frappe.set_user(AGENT)
		self.assertEqual(default_view_names(), {self.team_view.name})

	def test_view_the_caller_cannot_see_is_refused(self):
		for view in (self.other_view, self.site_default):
			with self.assertRaises(frappe.PermissionError):
				set_as_default(name=view.name)
		self.assertIsNone(frappe.defaults.get_user_default(get_default_view_key("CRM Lead")))

	def test_name_or_doctype_is_required(self):
		with self.assertRaises(frappe.ValidationError):
			set_as_default()

	def test_deleted_view_stops_being_default(self):
		set_as_default(name=self.own_view.name)
		frappe.delete_doc("CRM View Settings", self.own_view.name)

		self.assertIsNone(frappe.defaults.get_user_default(get_default_view_key("CRM Lead")))

	def test_new_default_replaces_the_old_one_of_the_same_doctype(self):
		deals = make_view("Own deals", dt="CRM Deal", user=AGENT)
		set_as_default(name=deals.name)
		set_as_default(name=self.team_view.name)
		set_as_default(name=self.own_view.name)

		self.assertEqual(default_view_names(), {self.own_view.name})
		self.assertEqual(default_view_names("CRM Deal"), {deals.name})

	def test_standard_view_is_made_and_stays_default_on_save(self):
		set_as_default(type="kanban", doctype="CRM Lead")
		kanban = create_or_update_standard_view({"type": "kanban", "doctype": "CRM Lead"})
		create_or_update_standard_view({"type": "list", "doctype": "CRM Lead"})

		self.assertEqual(default_view_names(), {kanban.name})

	def test_standard_view_keeps_filters_when_set_as_default(self):
		saved = create_or_update_standard_view(
			{"type": "list", "doctype": "CRM Lead", "filters": {"status": "New"}}
		)
		set_as_default(type="list", doctype="CRM Lead")

		self.assertEqual(
			json.loads(frappe.db.get_value("CRM View Settings", saved.name, "filters")), {"status": "New"}
		)
		self.assertEqual(default_view_names(), {saved.name})


class TestMoveDefaultViewsPatch(IntegrationTestCase):
	"""The patch moves today's `is_default` flags to frappe.defaults so no user's opening view changes."""

	def setUp(self):
		make_user(AGENT, "Sales User")
		make_user(OTHER_AGENT, "Sales User")
		make_user(MANAGER, "Sales Manager")
		self.addCleanup(frappe.set_user, "Administrator")

	def tearDown(self):
		frappe.db.rollback()
		clear_defaults_cache()

	def flag(self, view):
		frappe.db.set_value("CRM View Settings", view.name, "is_default", 1)
		return view

	def run_patch(self):
		from crm.patches.v1_0.move_default_views_to_user_defaults import execute

		execute()

	def test_moves_flags_and_clears_rows(self):
		own = self.flag(make_view("Own leads", user=AGENT))
		team = self.flag(make_view("Team leads", public=1))

		self.run_patch()

		self.assertFalse(frappe.db.exists("CRM View Settings", {"is_default": 1}))
		frappe.set_user(AGENT)
		self.assertEqual(default_view_names(), {own.name})
		for user in (OTHER_AGENT, MANAGER):
			frappe.set_user(user)
			self.assertEqual(default_view_names(), {team.name})

	def test_newest_flag_wins_and_unowned_rows_are_dropped(self):
		older = self.flag(make_view("Older leads", user=AGENT))
		newer = self.flag(make_view("Newer leads", user=AGENT))
		frappe.db.set_value("CRM View Settings", older.name, "modified", "2020-01-01", update_modified=False)
		self.flag(make_view("No one's leads"))
		gone = self.flag(make_view("Gone user's leads"))
		frappe.db.set_value("CRM View Settings", gone.name, "user", "gone.user@example.com")

		self.run_patch()

		frappe.set_user(AGENT)
		self.assertEqual(default_view_names(), {newer.name})
		frappe.set_user(OTHER_AGENT)
		self.assertEqual(default_view_names(), set())
		self.assertFalse(frappe.db.exists("DefaultValue", {"parent": "gone.user@example.com"}))

	def test_deleted_global_default_falls_back(self):
		team = self.flag(make_view("Team leads", public=1))
		self.run_patch()
		frappe.delete_doc("CRM View Settings", team.name, ignore_permissions=True)

		frappe.set_user(OTHER_AGENT)
		self.assertEqual(default_view_names(), set())
		self.assertIsNone(frappe.defaults.get_user_default(get_default_view_key("CRM Lead")))

	def test_own_standard_view_stays_default(self):
		frappe.set_user(AGENT)
		kanban = self.flag(create_or_update_standard_view({"type": "kanban", "doctype": "CRM Deal"}))

		self.run_patch()

		self.assertEqual(default_view_names("CRM Deal"), {kanban.name})


class TestRestoreStandardViewFilters(IntegrationTestCase):
	def setUp(self):
		frappe.set_user("Administrator")
		frappe.db.delete("CRM View Settings", {"user": "Administrator"})

	def tearDown(self):
		frappe.db.rollback()

	def make_standard_view(self, doctype, filters):
		create_or_update_standard_view({"doctype": doctype, "type": "list", "filters": filters})
		return frappe.db.get_value(
			"CRM View Settings", {"dt": doctype, "is_standard": 1, "user": "Administrator"}, "name"
		)

	def save_filters(self, name, filters):
		# tests skip Versions by default; the patch reads them, as a site keeps them
		view = frappe.get_doc("CRM View Settings", name)
		view.filters = json.dumps(filters)
		view.save(ignore_version=False)

	def run_patch(self):
		from crm.patches.v1_0.restore_standard_view_filters import execute

		execute()

	def get_filters(self, name):
		return json.loads(frappe.db.get_value("CRM View Settings", name, "filters"))

	def test_gives_back_filters_a_save_cleared(self):
		name = self.make_standard_view("CRM Deal", {"deal_owner": "@me"})
		self.save_filters(name, {})

		self.run_patch()

		self.assertEqual(self.get_filters(name), {"deal_owner": "@me"})

	def test_keeps_filters_the_user_set_since(self):
		name = self.make_standard_view("CRM Lead", {"status": "New"})
		self.save_filters(name, {})
		self.save_filters(name, {"status": "Contacted"})

		self.run_patch()

		self.assertEqual(self.get_filters(name), {"status": "Contacted"})

	def test_leaves_other_doctypes(self):
		name = self.make_standard_view("Contact", {"first_name": "Ann"})
		self.save_filters(name, {})

		self.run_patch()

		self.assertEqual(self.get_filters(name), {})
