# Copyright (c) 2023, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

import json

import frappe
from frappe.tests import IntegrationTestCase

from crm.api import list_view
from crm.api.doc import get_data
from crm.api.views import get_views
from crm.fcrm.doctype.crm_view_settings.crm_view_settings import (
	create,
	create_or_update_standard_view,
	get_visibility_filters,
	set_as_default,
	update,
)
from crm.tests.test_sidebar import AGENT, OTHER_AGENT, make_user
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

	def make_view(self, label, doctype, is_default=0):
		return frappe.get_doc(
			{
				"doctype": "CRM View Settings",
				"name": label,
				"label": label,
				"dt": doctype,
				"type": "list",
				"user": "Administrator",
				"is_default": is_default,
			}
		).insert()

	def test_name_only_call_clears_previous_default_of_same_doctype(self):
		old = self.make_view("Old Leads", "CRM Lead", is_default=1)
		new = self.make_view("New Leads", "CRM Lead")

		set_as_default(name=new.name)

		self.assertEqual(frappe.db.get_value("CRM View Settings", new.name, "is_default"), 1)
		self.assertEqual(frappe.db.get_value("CRM View Settings", old.name, "is_default"), 0)

	def test_name_only_call_keeps_default_of_other_doctype(self):
		deals = self.make_view("My Deals", "CRM Deal", is_default=1)
		leads = self.make_view("My Leads", "CRM Lead")

		set_as_default(name=leads.name)

		self.assertEqual(frappe.db.get_value("CRM View Settings", deals.name, "is_default"), 1)

	def test_saving_standard_view_keeps_it_default(self):
		set_as_default(type="kanban", doctype="CRM Lead")
		kanban = create_or_update_standard_view({"type": "kanban", "doctype": "CRM Lead"})

		self.assertEqual(frappe.db.get_value("CRM View Settings", kanban.name, "is_default"), 1)

	def test_saving_another_standard_view_keeps_chosen_default(self):
		set_as_default(type="kanban", doctype="CRM Lead")
		kanban = create_or_update_standard_view({"type": "kanban", "doctype": "CRM Lead"})
		list_view = create_or_update_standard_view({"type": "list", "doctype": "CRM Lead"})

		self.assertEqual(frappe.db.get_value("CRM View Settings", kanban.name, "is_default"), 1)
		self.assertEqual(frappe.db.get_value("CRM View Settings", list_view.name, "is_default"), 0)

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


class TestSplitView(IntegrationTestCase):
	"""A split view is stored as its own type and read like a list."""

	def setUp(self):
		frappe.set_user("Administrator")
		frappe.db.delete("CRM View Settings", {"user": "Administrator"})

	def tearDown(self):
		frappe.db.rollback()

	def test_standard_split_view_is_its_own_row(self):
		list_row = create_or_update_standard_view({"type": "list", "doctype": "CRM Lead"})
		split = create_or_update_standard_view(
			{"type": "split", "doctype": "CRM Lead", "filters": {"status": "New"}}
		)

		self.assertNotEqual(split.name, list_row.name)
		self.assertEqual((split.type, split.label, split.is_standard), ("split", "Split", 1))
		self.assertEqual(json.loads(split.filters), {"status": "New"})
		self.assertTrue(json.loads(split.columns))
		self.assertEqual(json.loads(list_row.reload().filters), {})

	def test_saved_split_view_keeps_its_type(self):
		view = {"label": "New leads", "type": "split", "doctype": "CRM Lead"}
		doc = create(view)
		self.assertEqual(doc.type, "split")
		self.assertTrue(json.loads(doc.columns))

		update({**view, "name": doc.name, "label": "Fresh leads"})
		self.assertEqual(
			frappe.db.get_value("CRM View Settings", doc.name, ["type", "label"]), ("split", "Fresh leads")
		)

	def test_set_as_default_takes_a_split_view(self):
		set_as_default(type="list", doctype="CRM Lead")
		set_as_default(type="split", doctype="CRM Lead")

		defaults = frappe.get_all(
			"CRM View Settings", {"dt": "CRM Lead", "user": "Administrator", "is_default": 1}, pluck="type"
		)
		self.assertEqual(defaults, ["split"])

	def test_get_data_reads_a_split_view_like_a_list(self):
		as_list = get_data("CRM Lead", {}, "modified desc", view={"view_type": "list"})
		as_split = get_data("CRM Lead", {}, "modified desc", view={"view_type": "split"})

		self.assertEqual(as_split["view_type"], "split")
		self.assertIsInstance(as_split["data"], list)
		self.assertEqual(as_split["data"], as_list["data"])
		self.assertEqual(as_split["columns"], as_list["columns"])

	def test_get_data_uses_the_split_view_columns(self):
		columns = [{"key": "email", "label": "Email", "type": "Data", "width": "12rem"}]
		create_or_update_standard_view(
			{"type": "split", "doctype": "CRM Lead", "columns": columns, "rows": ["name", "email"]}
		)

		as_split = get_data("CRM Lead", {}, "modified desc", view={"view_type": "split"})
		as_list = get_data("CRM Lead", {}, "modified desc", view={"view_type": "list"})

		self.assertEqual([column["key"] for column in as_split["columns"]], ["email"])
		self.assertNotEqual([column["key"] for column in as_list["columns"]], ["email"])

	def test_split_view_fetches_what_its_rows_draw(self):
		columns = [{"key": "email", "label": "Email", "type": "Data", "width": "12rem"}]
		lead = get_data(
			"CRM Lead", {}, "modified desc", columns=columns, rows=["name"], view={"view_type": "split"}
		)
		deal = get_data(
			"CRM Deal", {}, "modified desc", columns=columns, rows=["name"], view={"view_type": "split"}
		)
		as_list = get_data(
			"CRM Lead", {}, "modified desc", columns=columns, rows=["name"], view={"view_type": "list"}
		)

		self.assertLessEqual(
			{"lead_name", "first_name", "image", "organization", "status"}, set(lead["rows"])
		)
		self.assertLessEqual({"organization", "deal_value", "currency", "status"}, set(deal["rows"]))
		self.assertNotIn("image", as_list["rows"])

	def test_list_view_api_reads_a_split_view_like_a_list(self):
		as_list = list_view.get_list_view("CRM Lead", filters={}, order_by="modified desc")
		as_split = list_view.get_list_view(
			"CRM Lead", filters={}, order_by="modified desc", view_type="split"
		)

		self.assertEqual(as_split["view"]["type"], "split")
		self.assertIsNone(as_split["view"]["group_by_field"])
		self.assertEqual(as_split["records"], as_list["records"])

	def test_list_view_api_reads_a_split_view_of_any_doctype(self):
		frappe.get_doc({"doctype": "Contact", "first_name": "Split Rail Contact"}).insert()
		split = list_view.get_list_view(
			"Contact",
			filters={"first_name": "Split Rail Contact"},
			view_type="split",
			fields=["modified", "_assign"],
		)
		as_list = list_view.get_list_view("Contact", filters={"first_name": "Split Rail Contact"})

		self.assertEqual(split["view"]["type"], "split")
		self.assertEqual(split["columns"], as_list["columns"])
		record = split["records"][0]
		# what a rail row draws beyond the view's columns
		self.assertIn("modified", record)
		self.assertIn("_assign", record)

	def test_list_view_api_opens_a_saved_split_view(self):
		doc = create({"label": "New leads", "type": "split", "doctype": "CRM Lead"})

		self.assertEqual(list_view.get_list_view("CRM Lead", view_name=doc.name)["view"]["type"], "split")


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
				list_view.get_list_view("CRM Lead", view_name=view.name)["view"]["name"], view.name
			)
		for view in (self.agent_view, self.orphan):
			with self.assertRaises(frappe.PermissionError):
				list_view.get_list_view("CRM Lead", view_name=view.name)

	def test_no_user_sees_public_views_only(self):
		for user in ("", None):
			self.assertEqual(get_visibility_filters(user), {"public": 1})
