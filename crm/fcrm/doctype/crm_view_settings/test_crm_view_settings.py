# Copyright (c) 2023, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

import json

import frappe
from frappe.tests import IntegrationTestCase

from crm.api import list_view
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
CALCULATIONS = {"annual_revenue": "sum", "name": "count"}


def stored_grouping(name):
	value = frappe.db.get_value("CRM View Settings", name, "group_by_settings")
	return json.loads(value) if value else None


def stored_calculations(name):
	value = frappe.db.get_value("CRM View Settings", name, "calculations")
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

	def test_new_views_have_inline_editing_on_and_no_calculations(self):
		standard = create_or_update_standard_view({"type": "list", "doctype": "CRM Deal"})
		saved = create({"label": "Plain Deals", "type": "list", "doctype": "CRM Deal"})

		for doc in (standard, saved):
			self.assertEqual(frappe.db.get_value("CRM View Settings", doc.name, "inline_editing"), 1)
			self.assertIsNone(stored_calculations(doc.name))

	def test_list_settings_round_trip_through_every_save(self):
		view = {"type": "list", "doctype": "CRM Deal", "inline_editing": 0, "calculations": CALCULATIONS}
		standard = create_or_update_standard_view(view)
		saved = create({**view, "label": "Calculated Deals"})
		for doc in (standard, saved):
			self.assertEqual(frappe.db.get_value("CRM View Settings", doc.name, "inline_editing"), 0)
			self.assertEqual(stored_calculations(doc.name), CALCULATIONS)

		# get_views sends the stored JSON text, which a client may send back
		row = next(v for v in get_views("CRM Deal") if v.name == saved.name)
		update({**view, "name": saved.name, "label": row.label, "calculations": row.calculations})
		self.assertEqual(stored_calculations(saved.name), CALCULATIONS)
		self.assertEqual(list_view.get_saved_view("CRM Deal", saved.name).calculations, CALCULATIONS)

		update({**view, "name": saved.name, "inline_editing": 1, "calculations": None})
		self.assertEqual(frappe.db.get_value("CRM View Settings", saved.name, "inline_editing"), 1)
		self.assertIsNone(stored_calculations(saved.name))

	def test_a_save_without_the_keys_keeps_them(self):
		view = {"type": "list", "doctype": "CRM Deal"}
		doc = create_or_update_standard_view({**view, "inline_editing": 0, "calculations": CALCULATIONS})

		create_or_update_standard_view(view)

		self.assertEqual(frappe.db.get_value("CRM View Settings", doc.name, "inline_editing"), 0)
		self.assertEqual(stored_calculations(doc.name), CALCULATIONS)

	def test_saving_drops_invalid_calculations(self):
		view = {"type": "list", "doctype": "CRM Deal"}
		calculations = {"website": "sum", "no_such_field": "count", "annual_revenue": "sum"}
		doc = create_or_update_standard_view({**view, "calculations": calculations})
		self.assertEqual(stored_calculations(doc.name), {"annual_revenue": "sum"})

		create_or_update_standard_view({**view, "calculations": ["annual_revenue"]})
		self.assertIsNone(stored_calculations(doc.name))

	def test_removing_a_column_drops_its_calculation(self):
		columns = [{"key": "name", "label": "ID"}, {"key": "annual_revenue", "label": "Revenue"}]
		view = {"type": "list", "doctype": "CRM Deal", "label": "Revenue", "columns": columns}
		doc = create({**view, "calculations": CALCULATIONS})
		self.assertEqual(stored_calculations(doc.name), CALCULATIONS)

		# a save without calculations, as ViewControls sends, still prunes them
		update({**view, "name": doc.name, "columns": columns[:1]})
		self.assertEqual(stored_calculations(doc.name), {"name": "count"})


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
