from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from crm.api import lists as list_api
from crm.api.lists.permissions import LIST_PERMISSION_TYPES, get_list_permissions
from crm.fcrm.doctype.crm_fields_layout.crm_fields_layout import get_fields_layout
from crm.tests import load_crm_user_test_records
from crm.tests.test_search_sqlite import SALES_USER

# a submittable doctype with no CRM code: no controller, no list hooks, no layouts
DOCTYPE = "Test Generic Voucher"
FIELDS = [
	{"fieldname": "title", "label": "Title", "fieldtype": "Data", "reqd": 1, "in_list_view": 1},
	{"fieldname": "kind", "label": "Kind", "fieldtype": "Select", "options": "Small\nLarge"},
	{"fieldname": "quick_note", "label": "Quick Note", "fieldtype": "Data", "allow_in_quick_entry": 1},
	{
		"fieldname": "parent_voucher",
		"label": "Parent",
		"fieldtype": "Link",
		"options": DOCTYPE,
		"in_list_view": 1,
	},
	# a Link to a doctype a Sales User cannot read
	{"fieldname": "mailing_list", "label": "Mailing List", "fieldtype": "Link", "options": "Email Group"},
	{"fieldname": "handler", "label": "Handler", "fieldtype": "Link", "options": "User"},
	{"fieldname": "computed", "label": "Computed", "fieldtype": "Data", "reqd": 1, "read_only": 1},
	{"fieldname": "details", "label": "Details", "fieldtype": "Small Text"},
]


class TestGenericListPage(IntegrationTestCase):
	"""What the generic list page reads for a doctype CRM has no code for."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		load_crm_user_test_records()
		make_test_doctype()

	@classmethod
	def tearDownClass(cls):
		drop_test_doctype()
		super().tearDownClass()

	def setUp(self):
		frappe.set_user("Administrator")
		self.addCleanup(frappe.set_user, "Administrator")
		frappe.db.delete("CRM View Settings", {"dt": DOCTYPE})

	def tearDown(self):
		frappe.db.rollback()

	def test_quick_entry_has_required_and_quick_entry_fields(self):
		self.assertEqual(quick_entry_fieldnames(), ["title", "quick_note"])

	def test_quick_entry_layout_replaces_the_meta_fields(self):
		layout = [
			{"name": "t", "sections": [{"name": "s", "columns": [{"name": "c", "fields": ["details"]}]}]}
		]
		frappe.get_doc(
			{
				"doctype": "CRM Fields Layout",
				"dt": DOCTYPE,
				"type": "Quick Entry",
				"layout": frappe.as_json(layout),
			}
		).insert()

		self.assertEqual(quick_entry_fieldnames(), ["details"])

	def test_quick_entry_falls_back_to_every_field(self):
		frappe.db.set_value("DocField", {"parent": DOCTYPE}, {"reqd": 0, "allow_in_quick_entry": 0})
		frappe.clear_cache(doctype=DOCTYPE)
		self.addCleanup(frappe.clear_cache, doctype=DOCTYPE)

		every_field = [field.fieldname for field in frappe.get_meta(DOCTYPE).fields]
		self.assertEqual(quick_entry_fieldnames(), every_field)

	def test_list_without_a_sort_uses_the_meta_sort(self):
		frappe.db.set_value("DocType", DOCTYPE, {"sort_field": "title", "sort_order": "ASC"})
		frappe.clear_cache(doctype=DOCTYPE)
		self.addCleanup(frappe.clear_cache, doctype=DOCTYPE)

		self.assertEqual(generic_view("list")["view"]["order_by"], "title asc")

	def test_group_by_without_a_field_or_status_groups_by_owner(self):
		result = generic_view("group_by")
		self.assertEqual(result["view"]["group_by_field"], "owner")
		self.assertTrue(all(group["owner"] for group in result["records"]))

	def test_kanban_without_a_field_uses_the_first_select(self):
		result = generic_view("kanban")
		self.assertEqual(result["view"]["column_field"], "kind")
		self.assertEqual([column["name"] for column in result["columns"]], ["Small", "Large"])

	def test_kanban_keeps_a_picked_link_field(self):
		result = generic_view("kanban", column_field="parent_voucher")
		self.assertEqual(result["view"]["column_field"], "parent_voucher")

	def test_link_cells_get_the_linked_title(self):
		parent = make_voucher("Parent voucher")
		make_voucher("Child voucher", parent_voucher=parent)

		for result in (generic_view("list"), list_api.get_list_view(DOCTYPE)):
			self.assertEqual(voucher_titles(result), {f"{DOCTYPE}::{parent}": "Parent voucher"})

	def test_owner_and_modified_by_get_the_users_full_name(self):
		editor = make_user("voucher.editor@example.com")
		name = make_voucher("Handed over voucher")
		values = {"owner": SALES_USER, "modified_by": editor}
		frappe.db.set_value(DOCTYPE, name, values, update_modified=False)

		titles = list_api.get_list_view(DOCTYPE, fields=["owner", "modified_by"])["link_titles"]
		for user in (SALES_USER, editor):
			self.assertEqual(titles.get(f"User::{user}"), frappe.db.get_value("User", user, "full_name"))

	def test_kanban_link_titles_cover_every_column(self):
		parent = make_voucher("Parent voucher", kind="Large")
		make_voucher("Child voucher", kind="Small", parent_voucher=parent)

		result = list_api.get_kanban_view(DOCTYPE, card_fields=["parent_voucher"])
		self.assertEqual(voucher_titles(result), {f"{DOCTYPE}::{parent}": "Parent voucher"})

	def test_kanban_link_columns_get_titles_without_cards(self):
		parent = make_voucher("Parent voucher")

		result = generic_view("kanban", column_field="parent_voucher")
		self.assertEqual(result["link_titles"].get(f"{DOCTYPE}::{parent}"), "Parent voucher")

	def test_kanban_on_an_unreadable_link_lists_the_values_held(self):
		group = frappe.get_doc({"doctype": "Email Group", "title": "Test Voucher Mailing"}).insert()
		make_voucher("Mailed voucher", mailing_list=group.name)
		make_voucher("Unmailed voucher")

		frappe.set_user(SALES_USER)
		result = generic_view("kanban", column_field="mailing_list")
		self.assertEqual([column["name"] for column in result["columns"]], [group.name])

	def test_kanban_link_columns_stop_at_the_limit(self):
		for title in ("One", "Two", "Three"):
			make_voucher(title)

		with patch("crm.api.lists.query.LINK_COLUMN_LIMIT", 2):
			result = generic_view("kanban", column_field="parent_voucher")
		self.assertEqual(len(result["columns"]), 2)

	def test_kanban_user_columns_are_the_users_holding_records(self):
		make_voucher("Handled", handler=SALES_USER)
		make_voucher("Admin handled", handler="Administrator")
		make_voucher("Guest handled", handler="Guest")

		result = generic_view("kanban", column_field="handler")
		self.assertEqual(column_names(result), users_by_full_name("Administrator", SALES_USER))
		self.assertNotIn("Guest", result["hidden_columns"])

	def test_kanban_user_columns_hide_other_enabled_system_users(self):
		make_voucher("Handled", handler=SALES_USER)
		idle = make_user("idle-handler@example.com")
		disabled = make_user("disabled-handler@example.com", enabled=0)
		website = make_user("website-handler@example.com", user_type="Website User")

		hidden = generic_view("kanban", column_field="handler")["hidden_columns"]
		self.assertIn(idle, hidden)
		self.assertFalse({disabled, website, SALES_USER, "Administrator", "Guest"} & set(hidden))

	def test_kanban_user_columns_ignore_the_filters(self):
		make_voucher("Small handled", kind="Small", handler=SALES_USER)
		make_voucher("Large handled", kind="Large", handler="Administrator")

		result = list_api.get_kanban_view(DOCTYPE, filters={"kind": "Small"}, column_field="handler")
		self.assertEqual(column_names(result), users_by_full_name("Administrator", SALES_USER))

	def test_kanban_drops_a_saved_guest_column_and_keeps_the_rest(self):
		columns = [{"name": "Guest"}, {"name": "Administrator"}, {"name": SALES_USER, "delete": True}]

		result = generic_view("kanban", column_field="handler", kanban_columns=columns)
		self.assertEqual(column_names(result), ["Administrator"])
		self.assertEqual(result["hidden_columns"], [SALES_USER])

	def test_generic_kanban_cards_carry_activity_counts(self):
		name = make_voucher("Small voucher", kind="Small")
		frappe.get_doc(
			doctype="FCRM Note", title="Card note", reference_doctype=DOCTYPE, reference_docname=name
		).insert()

		card = next(card for card in kanban_cards() if card["name"] == name)
		self.assertEqual(card["_note_count"], 1)
		self.assertEqual((card["_email_count"], card["_task_count"], card["_comment_count"]), (0, 0, 0))

	def test_generic_kanban_cards_carry_the_extra_fields(self):
		make_voucher("Small voucher", kind="Small", details="Extra")

		self.assertEqual({card["details"] for card in kanban_cards(fields=["details"])}, {"Extra"})

	def test_submittable_doctype_offers_submit_and_cancel(self):
		permissions = get_list_permissions(DOCTYPE)
		self.assertTrue(permissions["submit"])
		self.assertTrue(permissions["cancel"])
		self.assertEqual(generic_view("list")["permissions"], permissions)

	def test_other_doctypes_never_offer_submit_cancel_or_a_disallowed_import(self):
		permissions = get_list_permissions("ToDo")
		self.assertFalse(permissions["submit"])
		self.assertFalse(permissions["cancel"])
		self.assertFalse(permissions["import"])

	def test_permissions_follow_the_user_roles(self):
		frappe.set_user(SALES_USER)
		permissions = get_list_permissions(DOCTYPE)
		self.assertEqual(
			permissions,
			{ptype: False for ptype in LIST_PERMISSION_TYPES} | {"export": True},
		)


def generic_view(view_type, **kwargs):
	"""The list or kanban view as the generic page loads it with nothing saved: no sort or split field."""
	if view_type == "kanban":
		return list_api.get_kanban_view(DOCTYPE, filters={}, **kwargs)
	return list_api.get_list_view(DOCTYPE, filters={}, view_type=view_type, **kwargs)


def column_names(result):
	return [column["name"] for column in result["columns"]]


def voucher_titles(result):
	"""The link titles of voucher Links, leaving out the owner's and modifier's names."""
	return {key: title for key, title in result["link_titles"].items() if key.startswith(f"{DOCTYPE}::")}


def users_by_full_name(*users):
	return sorted(users, key=lambda user: frappe.db.get_value("User", user, "full_name"))


def make_user(email, enabled=1, user_type="System User"):
	"""A user; a System User gets Sales User, since a user with no desk role is a Website User."""
	roles = [{"role": "Sales User"}] if user_type == "System User" else []
	user = frappe.get_doc(
		doctype="User", email=email, first_name=email.split("@")[0], enabled=enabled, roles=roles
	)
	user.flags.no_welcome_mail = True
	return user.insert().name


def kanban_cards(**kwargs):
	return [card for column in generic_view("kanban", **kwargs)["columns"] for card in column["records"]]


def quick_entry_fieldnames(doctype=DOCTYPE):
	tabs = get_fields_layout(doctype, "Quick Entry")
	return [
		field["fieldname"]
		for tab in tabs
		for section in tab["sections"]
		for column in section["columns"]
		for field in column["fields"]
	]


def make_voucher(title, **values):
	return frappe.get_doc({"doctype": DOCTYPE, "title": title, "computed": "x", **values}).insert().name


def drop_test_doctype():
	frappe.db.rollback()
	frappe.set_user("Administrator")
	frappe.delete_doc("DocType", DOCTYPE, force=True)
	frappe.db.commit()  # DocType changes are DDL and commit anyway  # nosemgrep


def make_test_doctype():
	if frappe.db.exists("DocType", DOCTYPE):
		frappe.db.delete(DOCTYPE)
		return
	frappe.get_doc(
		{
			"doctype": "DocType",
			"name": DOCTYPE,
			"module": "FCRM",
			"custom": 1,
			"is_submittable": 1,
			"title_field": "title",
			"show_title_field_in_link": 1,
			"autoname": "hash",
			"fields": FIELDS,
			"permissions": [
				{"role": "System Manager", "read": 1, "write": 1, "create": 1, "delete": 1}
				| {"submit": 1, "cancel": 1, "amend": 1, "export": 1, "import": 0},
				# DocPerm defaults write, create and delete to 1
				{"role": "Sales User", "read": 1, "export": 1, "write": 0, "create": 0, "delete": 0},
			],
		}
	).insert()
	frappe.db.commit()  # DocType changes are DDL and commit anyway  # nosemgrep
