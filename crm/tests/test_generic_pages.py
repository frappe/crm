from urllib.parse import urlparse

import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import get_url

from crm.api import lists as list_api
from crm.api import record
from crm.api.generic_pages import (
	check_doctype_opens,
	clear_doctype_slugs,
	get_doctype_slugs,
	get_openable_doctypes,
	get_url_to_page,
	has_hand_built_page,
)
from crm.api.lists.view_defaults import get_standard_view_defaults
from crm.fcrm.doctype.crm_view_settings.crm_view_settings import (
	create,
	create_or_update_standard_view,
	update,
)
from crm.tests import OTHER_HOST, load_crm_user_test_records, request_from_other_host
from crm.tests.test_search_sqlite import SALES_USER

# a Sales User reads ToDo but not Role
READABLE, UNREADABLE = "ToDo", "Role"
SINGLE, CHILD_TABLE = "FCRM Settings", "CRM Products"


class TestGenericPages(IntegrationTestCase):
	"""One reach rule decides which doctypes open, for the routes and the generic APIs alike."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		load_crm_user_test_records()

	def setUp(self):
		self.addCleanup(frappe.set_user, "Administrator")

	def test_openable_doctypes_leave_out_singles_child_tables_and_virtual_doctypes(self):
		doctypes = get_openable_doctypes()

		for doctype in (READABLE, "CRM Lead", "CRM Organization"):
			self.assertIn(doctype, doctypes)
		for doctype in (SINGLE, CHILD_TABLE, *virtual_doctypes()):
			self.assertNotIn(doctype, doctypes)

	def test_openable_doctypes_are_oldest_first(self):
		created = [frappe.db.get_value("DocType", name, "creation") for name in get_openable_doctypes()]
		self.assertEqual(created, sorted(created))

	def test_slug_is_lowercase_with_hyphens(self):
		slugs = get_doctype_slugs()

		self.assertEqual(slugs["todo"], "ToDo")
		self.assertEqual(slugs["crm-lead"], "CRM Lead")
		self.assertNotIn("fcrm-settings", slugs)

	def test_first_created_doctype_keeps_a_shared_slug(self):
		older = next(name for name in get_openable_doctypes() if " " in name)
		newer = make_doctype(older.replace(" ", "-"))
		self.addCleanup(clear_doctype_slugs)
		self.addCleanup(frappe.db.delete, "DocType", newer)

		self.assertIn(newer, get_openable_doctypes())
		self.assertEqual(get_doctype_slugs()[older.lower().replace(" ", "-")], older)
		self.assertNotIn(newer, get_doctype_slugs().values())

	def test_slug_map_is_cached_until_a_doctype_changes(self):
		get_doctype_slugs()
		name = make_doctype("Slug Cache Test", clear_cache=False)
		self.addCleanup(clear_doctype_slugs)
		self.addCleanup(frappe.db.delete, "DocType", name)

		self.assertNotIn("slug-cache-test", get_doctype_slugs())
		clear_doctype_slugs()
		self.assertEqual(get_doctype_slugs()["slug-cache-test"], name)

	def test_deleting_a_doctype_drops_its_slug(self):
		name = make_doctype("Slug Delete Test")
		self.addCleanup(clear_doctype_slugs)
		self.addCleanup(frappe.db.delete, "DocType", name)
		self.assertEqual(get_doctype_slugs()["slug-delete-test"], name)

		# Frappe runs no doc events for a DocType delete, so no hook can clear the map
		frappe.delete_doc("DocType", name)
		self.assertNotIn("slug-delete-test", get_doctype_slugs())

	def test_deleting_two_doctypes_in_a_row_drops_both_slugs(self):
		names = [make_doctype("Slug Delete One"), make_doctype("Slug Delete Two")]
		self.addCleanup(clear_doctype_slugs)
		for name in names:
			self.addCleanup(frappe.db.delete, "DocType", name)

		for name, slug in zip(names, ("slug-delete-one", "slug-delete-two"), strict=True):
			self.assertEqual(get_doctype_slugs()[slug], name)
			frappe.delete_doc("DocType", name)
			self.assertNotIn(slug, get_doctype_slugs())

	def test_slug_map_rebuilds_when_redis_loses_the_metadata_version(self):
		name = make_doctype("Slug Version Test")
		self.addCleanup(clear_doctype_slugs)
		self.addCleanup(frappe.db.delete, "DocType", name)
		frappe.cache.delete_value("metadata_version")
		self.assertEqual(get_doctype_slugs()["slug-version-test"], name)

		# a row gone with no cache clear, then the version lost again (eviction, Redis restart)
		frappe.db.delete("DocType", name)
		frappe.cache.delete_value("metadata_version")
		self.assertNotIn("slug-version-test", get_doctype_slugs())

	def test_slug_map_cache_is_cleared_when_a_doctype_changes_or_the_site_migrates(self):
		hook = "crm.api.generic_pages.clear_doctype_slugs"
		doctype_events = frappe.get_hooks("doc_events", app_name="crm")["DocType"]
		for event in ("on_update", "after_rename"):
			self.assertIn(hook, doctype_events[event])
		self.assertIn(hook, frappe.get_hooks("after_migrate", app_name="crm"))

	def test_generic_and_built_in_doctypes_open(self):
		frappe.set_user(SALES_USER)
		for doctype in (READABLE, "CRM Lead"):
			check_doctype_opens(doctype)

	def test_doctypes_that_do_not_open_raise_does_not_exist(self):
		for doctype in (SINGLE, CHILD_TABLE, "No Such Doctype", *virtual_doctypes()):
			with self.subTest(doctype=doctype), self.assertRaises(frappe.DoesNotExistError):
				check_doctype_opens(doctype)

	def test_unreadable_doctype_raises_permission_error(self):
		frappe.set_user(SALES_USER)
		with self.assertRaises(frappe.PermissionError):
			check_doctype_opens(UNREADABLE)

	def test_generic_apis_give_the_same_answer(self):
		frappe.set_user(SALES_USER)
		calls = (
			lambda doctype: list_api.get_list_view(doctype, page_length=1),
			lambda doctype: list_api.get_kanban_view(doctype),
			lambda doctype: record.get_activities(doctype, doctype),
			lambda doctype: record.update_record(doctype, doctype, {}, {}),
		)
		for call in calls:
			with self.assertRaises(frappe.DoesNotExistError):
				call(SINGLE)
			with self.assertRaises(frappe.PermissionError):
				call(UNREADABLE)

	def test_generic_doctype_views_have_no_route_name(self):
		generic = create(saved_view(READABLE, route_name="Generic List"))
		built_in = create(saved_view("CRM Lead"))

		self.assertEqual(generic.route_name, "")
		self.assertEqual(built_in.route_name, "Leads")

		generic.reload()
		update({**saved_view(READABLE, route_name="Generic List"), "name": generic.name})
		self.assertEqual(frappe.db.get_value("CRM View Settings", generic.name, "route_name"), "")

	def test_generic_doctype_standard_views_have_no_route_name(self):
		standard = create_or_update_standard_view(saved_view(READABLE, route_name="Generic List"))
		self.assertEqual(standard.route_name, "")

	def test_moved_organization_views_keep_their_route_name(self):
		# the generic list page sends no route_name; the views still match the Organizations route
		saved = create(saved_view("CRM Organization", route_name=""))
		standard = create_or_update_standard_view(saved_view("CRM Organization", route_name=""))

		self.assertEqual(saved.route_name, "Organizations")
		self.assertEqual(standard.route_name, "Organizations")

	def test_moved_organization_takes_the_generic_defaults(self):
		self.assertFalse(has_hand_built_page("CRM Organization"))
		self.assertTrue(has_hand_built_page("CRM Lead"))
		self.assertFalse(has_hand_built_page(READABLE))
		# CRM Organization has no status field; its kanban defaults to its first Select
		self.assertEqual(get_standard_view_defaults("CRM Organization")["column_field"], "no_of_employees")
		self.assertEqual(get_standard_view_defaults("CRM Lead")["column_field"], "status")

	def test_doctype_with_no_status_or_select_field(self):
		# Group by falls back to owner; kanban has no field, and the list page asks for one
		defaults = get_standard_view_defaults("FCRM Note")
		self.assertEqual(defaults["group_by_field"], "owner")
		self.assertIsNone(defaults["column_field"])

	def test_moved_organization_kanban_runs_on_its_select_field(self):
		view = list_api.get_kanban_view("CRM Organization", filters={})
		self.assertEqual(view["view"]["column_field"], "no_of_employees")
		self.assertEqual([column["name"] for column in view["columns"][:2]], ["1-10", "11-50"])

	def test_moved_contact_views_keep_their_route_name(self):
		saved = create(saved_view("Contact", route_name=""))
		standard = create_or_update_standard_view(saved_view("Contact", route_name=""))

		self.assertEqual(saved.route_name, "Contacts")
		self.assertEqual(standard.route_name, "Contacts")

	def test_moved_contact_takes_the_generic_defaults(self):
		self.assertFalse(has_hand_built_page("Contact"))
		# the meta sort, where the built-in page sorted by modified
		self.assertEqual(
			get_standard_view_defaults("Contact"),
			{"order_by": "creation desc", "group_by_field": "status", "column_field": "status"},
		)


class TestUrlToPage(IntegrationTestCase):
	"""get_url_to_page gives each doctype the CRM URL the router opens."""

	def test_built_in_page(self):
		self.assertEqual(get_url_to_page("CRM Lead"), get_url("/crm/leads"))
		self.assertEqual(get_url_to_page("CRM Deal", "CRM-DEAL-1"), get_url("/crm/deals/CRM-DEAL-1"))

	def test_moved_built_in_page_keeps_its_old_url(self):
		self.assertEqual(get_url_to_page("CRM Organization", "Acme"), get_url("/crm/organizations/Acme"))
		self.assertEqual(get_url_to_page("Contact", "Jane Doe"), get_url("/crm/contacts/Jane%20Doe"))

	def test_empty_name_opens_the_list(self):
		self.assertEqual(get_url_to_page("CRM Lead", ""), get_url("/crm/leads"))
		self.assertEqual(get_url_to_page(READABLE, ""), get_url("/crm/todo"))

	def test_dialog_record_has_an_address_under_its_list(self):
		self.assertEqual(get_url_to_page("CRM Task", "TASK-1"), get_url("/crm/tasks/TASK-1"))
		self.assertEqual(get_url_to_page("FCRM Note", "NOTE-1"), get_url("/crm/notes/NOTE-1"))
		self.assertEqual(get_url_to_page("CRM Call Log", "CALL-1"), get_url("/crm/call-logs/CALL-1"))

	def test_url_uses_the_site_host_not_the_request_host(self):
		with request_from_other_host():
			self.assertIn(OTHER_HOST, get_url("/crm"))
			url = get_url_to_page("CRM Lead", "CRM-LEAD-1")
		self.assertEqual(urlparse(url).hostname, frappe.local.site)

	def test_generic_page(self):
		self.assertEqual(get_url_to_page(READABLE), get_url("/crm/todo"))
		self.assertEqual(get_url_to_page(READABLE, "td1"), get_url("/crm/todo/td1"))

	def test_generic_page_of_a_slug_that_clashes_with_a_page_word(self):
		self.assertEqual(get_url_to_page("Dashboard"), get_url("/crm/app/dashboard"))
		self.assertEqual(get_url_to_page("Dashboard", "Sales"), get_url("/crm/app/dashboard/Sales"))

	def test_record_name_is_encoded(self):
		name = "a/b #c?d%e f"
		encoded = "a%2Fb%20%23c%3Fd%25e%20f"
		self.assertEqual(get_url_to_page(READABLE, name), get_url(f"/crm/todo/{encoded}"))
		self.assertEqual(get_url_to_page("CRM Lead", name), get_url(f"/crm/leads/{encoded}"))

	def test_no_url_for_a_doctype_that_does_not_open(self):
		for doctype in (SINGLE, CHILD_TABLE, "No Such Doctype", *virtual_doctypes()):
			self.assertIsNone(get_url_to_page(doctype, "x"))

	def test_no_url_for_a_doctype_that_lost_its_slug_to_an_older_one(self):
		older = next(name for name in get_openable_doctypes() if " " in name)
		newer = make_doctype(older.replace(" ", "-"))
		self.addCleanup(clear_doctype_slugs)
		self.addCleanup(frappe.db.delete, "DocType", newer)

		self.assertIsNone(get_url_to_page(newer))
		self.assertIsNotNone(get_url_to_page(older))


def saved_view(doctype, **kwargs):
	return {"label": f"Reach test {doctype}", "doctype": doctype, "type": "list", **kwargs}


def make_doctype(name, clear_cache=True):
	"""A DocType row only: enough for the slug map, with no table behind it."""
	now = frappe.utils.now()
	DocType = frappe.qb.DocType("DocType")
	# custom: a delete needs no developer mode and leaves controller files alone
	frappe.qb.into(DocType).columns("name", "module", "custom", "creation", "modified").insert(
		name, "FCRM", 1, now, now
	).run()
	if clear_cache:
		clear_doctype_slugs()
	return name


def virtual_doctypes():
	return frappe.get_all("DocType", {"is_virtual": 1}, pluck="name", limit=3)
