import json

import frappe
from frappe.cache_manager import clear_defaults_cache
from frappe.tests import IntegrationTestCase

from crm.api import lists as list_api
from crm.api import views as old_views
from crm.api.lists import ui as list_ui
from crm.fcrm.doctype.crm_view_settings import crm_view_settings
from crm.tests.test_record_api import DeprecatedPathRules
from crm.tests.test_sidebar import AGENT, MANAGER, OTHER_AGENT, make_user
from crm.tests.test_sidebar_views import make_view

SECOND_MANAGER = "list.views.manager@example.com"
SAVED_VIEW_KEYS = {"name", "label", "dt", "type", "public", "pinned", "is_standard"}


class TestViewSettingsDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = crm_view_settings
	moved = frozenset(
		{
			"create",
			"update",
			"create_or_update_standard_view",
			"delete",
			"public",
			"pin",
			"set_as_default",
			"fetch_and_update_kanban_columns",
		}
	)


class TestViewsDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = old_views
	moved = frozenset({"get_views"})


def stored(name, fieldname):
	return frappe.db.get_value("CRM View Settings", name, fieldname)


class TestSaveView(IntegrationTestCase):
	def setUp(self):
		make_user(AGENT, "Sales User")
		make_user(OTHER_AGENT, "Sales User")
		make_user(MANAGER, "Sales Manager")
		make_user(SECOND_MANAGER, "Sales Manager")
		self.addCleanup(frappe.set_user, "Administrator")
		frappe.set_user(AGENT)

	def test_new_view_gets_the_default_columns_and_its_rows(self):
		saved = list_api.save_view("CRM Lead", "Open leads", filters={"status": "Open"})

		self.assertEqual(set(saved), SAVED_VIEW_KEYS)
		self.assertEqual((saved["dt"], saved["type"], saved["label"]), ("CRM Lead", "list", "Open leads"))
		columns = json.loads(stored(saved["name"], "columns"))
		rows = json.loads(stored(saved["name"], "rows"))
		self.assertTrue(columns)
		self.assertTrue({"name", *[column["key"] for column in columns]} <= set(rows))
		self.assertEqual(stored(saved["name"], "route_name"), "Leads")
		self.assertEqual(stored(saved["name"], "user"), AGENT)

	def test_update_keeps_what_is_left_out(self):
		name = list_api.save_view("CRM Lead", "Open leads", filters={"status": "Open"})["name"]

		list_api.save_view("CRM Lead", order_by="creation desc", name=name)

		self.assertEqual(json.loads(stored(name, "filters")), {"status": "Open"})
		self.assertEqual(stored(name, "order_by"), "creation desc")
		self.assertEqual(stored(name, "label"), "Open leads")

	def test_new_view_needs_a_label(self):
		with self.assertRaises(frappe.ValidationError):
			list_api.save_view("CRM Lead", filters={})

	def test_name_of_another_doctype_is_refused(self):
		name = list_api.save_view("CRM Lead", "Open leads")["name"]
		with self.assertRaises(frappe.ValidationError):
			list_api.save_view("CRM Deal", "Open deals", name=name)

	def test_another_users_view_is_refused(self):
		name = list_api.save_view("CRM Lead", "Mine")["name"]
		frappe.set_user(OTHER_AGENT)
		with self.assertRaises(frappe.PermissionError):
			list_api.save_view("CRM Lead", "Theirs", name=name)
		with self.assertRaises(frappe.PermissionError):
			list_api.delete_view(name)

	def test_standard_view_is_found_or_made_by_type(self):
		first = list_api.save_view("CRM Lead", view_type="kanban", is_standard=True)
		second = list_api.save_view("CRM Lead", view_type="kanban", is_standard=True, order_by="modified asc")

		self.assertEqual(first["name"], second["name"])
		self.assertEqual((first["label"], first["is_standard"]), ("Kanban", 1))
		self.assertEqual(stored(first["name"], "column_field"), "status")
		self.assertEqual(stored(first["name"], "filters"), "{}")
		self.assertTrue(json.loads(stored(first["name"], "kanban_columns")))

	def test_pin_and_public(self):
		name = list_api.save_view("CRM Lead", "Mine", is_pinned=True)["name"]
		self.assertEqual(stored(name, "pinned"), 1)
		with self.assertRaises(frappe.PermissionError):
			list_api.save_view("CRM Lead", is_public=True, name=name)

		frappe.set_user(MANAGER)
		name = list_api.save_view("CRM Lead", "Team", is_pinned=True)["name"]
		saved = list_api.save_view("CRM Lead", is_public=True, is_pinned=False, name=name)

		self.assertEqual((saved["public"], saved["pinned"]), (1, 0))
		self.assertEqual(stored(name, "user"), "")

	def test_only_a_manager_makes_a_view_public(self):
		with self.assertRaises(frappe.PermissionError):
			list_api.save_view("CRM Lead", "Everyone's", is_public=True)

		frappe.set_user(MANAGER)
		name = list_api.save_view("CRM Lead", "Team", is_public=True)["name"]
		frappe.set_user(OTHER_AGENT)
		with self.assertRaises(frappe.PermissionError):
			list_api.save_view("CRM Lead", "Renamed", name=name)

		frappe.set_user(SECOND_MANAGER)
		list_api.save_view("CRM Lead", "Renamed", name=name)
		self.assertEqual(stored(name, "label"), "Renamed")

	def test_standard_view_stays_private(self):
		frappe.set_user(MANAGER)
		with self.assertRaises(frappe.ValidationError):
			list_api.save_view("CRM Lead", is_standard=True, is_public=True)

	def test_empty_grouping_clears_it(self):
		grouping = {"fields": ["status"]}
		name = list_api.save_view("CRM Lead", "Grouped", group_by_settings=grouping)["name"]
		self.assertEqual(json.loads(stored(name, "group_by_settings")), grouping)

		list_api.save_view("CRM Lead", group_by_settings={}, name=name)

		self.assertIsNone(stored(name, "group_by_settings"))

	def test_delete_view(self):
		name = list_api.save_view("CRM Lead", "Mine")["name"]

		list_api.delete_view(name)

		self.assertFalse(frappe.db.exists("CRM View Settings", name))
		with self.assertRaises(frappe.DoesNotExistError):
			list_api.delete_view(name)


class TestSetDefaultView(IntegrationTestCase):
	def setUp(self):
		make_user(AGENT, "Sales User")
		self.addCleanup(frappe.set_user, "Administrator")
		frappe.set_user(AGENT)

	def tearDown(self):
		frappe.db.rollback()
		clear_defaults_cache()

	def test_saved_view(self):
		name = list_api.save_view("CRM Lead", "Mine")["name"]

		self.assertEqual(list_api.set_default_view(name), {"name": name, "dt": "CRM Lead"})
		self.assertEqual([view.name for view in list_api.get_views("CRM Lead") if view.is_default], [name])

	def test_standard_view_is_made_when_missing(self):
		frappe.db.delete("CRM View Settings", {"user": AGENT})

		default = list_api.set_default_view(doctype="CRM Lead", view_type="group_by")

		self.assertEqual(stored(default["name"], "type"), "group_by")
		self.assertEqual(stored(default["name"], "is_standard"), 1)

	def test_made_group_by_view_groups_as_the_list_does(self):
		# status when the doctype has one, else owner; Set As Default keeps the grouping
		frappe.db.delete("CRM View Settings", {"user": AGENT})
		for doctype, fieldname in (
			("CRM Lead", "status"),
			("CRM Deal", "status"),
			("CRM Organization", "owner"),
		):
			unsaved = list_api.get_list_view(doctype, view_type="group_by")["view"]["group_by_field"]
			default = list_api.set_default_view(doctype=doctype, view_type="group_by")

			self.assertEqual(unsaved, fieldname, doctype)
			self.assertEqual(stored(default["name"], "group_by_field"), fieldname, doctype)

	def test_answer_names_the_views_own_doctype(self):
		name = list_api.save_view("CRM Lead", "Mine")["name"]

		self.assertEqual(list_api.set_default_view(name, doctype="CRM Deal")["dt"], "CRM Lead")


class TestOldViewSettingsPaths(IntegrationTestCase):
	"""The old CRM View Settings methods keep their arguments and answers."""

	def setUp(self):
		make_user(AGENT, "Sales User")
		make_user(MANAGER, "Sales Manager")
		self.addCleanup(frappe.set_user, "Administrator")
		frappe.set_user(AGENT)

	def test_create_and_update_take_json_text_and_return_the_document(self):
		doc = crm_view_settings.create(
			{"doctype": "CRM Lead", "label": "Old", "filters": '{"status": "Open"}', "columns": "[]"}
		)
		self.assertEqual(doc.doctype, "CRM View Settings")
		self.assertEqual(json.loads(doc.filters), {"status": "Open"})

		updated = crm_view_settings.update({"doctype": "CRM Lead", "name": doc.name, "label": "Renamed"})

		self.assertEqual(updated.label, "Renamed")
		self.assertEqual(json.loads(updated.filters), {})

	def test_pin_and_delete(self):
		doc = crm_view_settings.create({"doctype": "CRM Lead", "label": "Old"})

		crm_view_settings.pin(doc.name, 1)
		self.assertEqual(stored(doc.name, "pinned"), 1)

		crm_view_settings.delete(doc.name)
		crm_view_settings.delete(doc.name)
		self.assertFalse(frappe.db.exists("CRM View Settings", doc.name))

	def test_old_public_lets_a_manager_change_only_a_view_they_may_edit(self):
		private = crm_view_settings.create({"doctype": "CRM Lead", "label": "Agent's"})
		frappe.set_user(MANAGER)
		own = crm_view_settings.create({"doctype": "CRM Lead", "label": "Manager's"})

		crm_view_settings.public(own.name, 1)
		self.assertEqual((stored(own.name, "public"), stored(own.name, "user")), (1, ""))
		with self.assertRaises(frappe.PermissionError):
			crm_view_settings.public(private.name, 1)

	def test_old_set_as_default(self):
		doc = crm_view_settings.create({"doctype": "CRM Lead", "label": "Old"})

		self.assertIsNone(crm_view_settings.set_as_default(doc.name))

		self.assertEqual(
			[view.name for view in list_api.get_views("CRM Lead") if view.is_default], [doc.name]
		)

	def test_old_standard_save_gives_default_columns_when_sent_none(self):
		standard = {"doctype": "CRM Lead", "type": "list"}
		first = crm_view_settings.create_or_update_standard_view(
			{**standard, "columns": '[{"key": "status"}]'}
		)
		self.assertEqual(json.loads(first.columns), [{"key": "status"}])

		second = crm_view_settings.create_or_update_standard_view(standard)

		self.assertEqual(second.name, first.name)
		self.assertTrue(len(json.loads(second.columns)) > 1)

	def test_old_get_views_returns_the_same_rows(self):
		self.assertEqual(old_views.get_views("CRM Lead"), list_api.get_views("CRM Lead"))


class TestKanbanColumns(IntegrationTestCase):
	def setUp(self):
		make_user(AGENT, "Sales User")
		make_user(OTHER_AGENT, "Sales User")
		self.addCleanup(frappe.set_user, "Administrator")
		frappe.set_user(AGENT)

	def test_new_values_join_as_hidden_columns(self):
		saved = list_api.save_view(
			"CRM Lead", "Board", view_type="kanban", column_field="status", kanban_columns=[{"name": "New"}]
		)

		columns = list_ui.fetch_and_update_kanban_columns(saved["name"])

		self.assertEqual(columns[0], {"name": "New"})
		self.assertTrue(all(column["delete"] for column in columns[1:]))
		self.assertEqual(
			json.loads(crm_view_settings.fetch_and_update_kanban_columns(saved["name"])), columns
		)

	def test_list_view_has_no_kanban_columns(self):
		saved = list_api.save_view("CRM Lead", "Plain")
		self.assertIsNone(list_ui.fetch_and_update_kanban_columns(saved["name"]))

	def test_view_the_user_cannot_see_is_refused(self):
		view = make_view("Hidden", user=OTHER_AGENT)
		with self.assertRaises(frappe.PermissionError):
			list_ui.fetch_and_update_kanban_columns(view.name)

	def test_public_view_the_user_cannot_edit_is_refused(self):
		view = make_view("Team board", public=1)
		with self.assertRaises(frappe.PermissionError):
			list_ui.fetch_and_update_kanban_columns(view.name)
