import inspect
import types
import typing

import frappe
from frappe.desk.form.assign_to import add as assign_add
from frappe.tests import IntegrationTestCase

import crm.api
from crm.api import activities, doc, record
from crm.api.deprecation import is_route
from crm.api.record import connections
from crm.api.record import ui as record_ui
from crm.api.record.linking_doctypes import get_linking_doctypes as get_doctypes_linking_to
from crm.fcrm.doctype.crm_deal.test_crm_deal import create_test_deal, create_test_user_with_role

REPLACED = {
	"get_assigned_users": "get_assignees",
	"remove_assignments": "remove_assignees",
	"add_seen": "mark_as_seen",
	"get_linked_docs_of_document": "get_linked_records",
	"remove_linked_doc_reference": "unlink_records",
	"delete_bulk_docs": "delete_records",
}


class AgentApiRules:
	"""Every whitelisted method in `api_module` follows the agent-first API rules.

	Reads are GET only, writes POST only; `reads_with_post` are reads whose
	arguments do not fit a query string, so they take POST too. `moved_to` wrappers
	(of old names in the same module too) are left to `DeprecatedPathRules`, and `not_checked`
	to the build that moves them.
	"""

	api_module = None
	methods = frozenset()
	reads = frozenset()
	reads_with_post = frozenset()
	not_checked = frozenset()

	def test_module_has_exactly_its_methods(self):
		self.assertEqual({fn.__name__ for fn in self.get_checked_functions()}, set(self.methods))

	def test_first_docstring_line_is_short_and_every_argument_has_a_line(self):
		for fn in self.get_checked_functions():
			docstring = inspect.getdoc(fn)
			self.assertTrue(docstring, fn.__name__)
			self.assertLess(len(docstring.splitlines()[0]), 80, fn.__name__)
			lines = docstring.splitlines()
			for name in inspect.signature(fn).parameters:
				self.assertTrue(any(line.startswith(f"{name}: ") for line in lines), f"{fn.__name__}({name})")

	def test_arguments_have_real_types_not_json_text(self):
		for fn in self.get_checked_functions():
			for name, parameter in inspect.signature(fn).parameters.items():
				self.assertIsNot(parameter.annotation, inspect.Parameter.empty, f"{fn.__name__}({name})")
				self.assertFalse(is_json_text(parameter.annotation), f"{fn.__name__}({name})")

	def test_reads_are_get_only_and_writes_are_post_only(self):
		for fn in self.get_checked_functions():
			methods = frappe.allowed_http_methods_for_whitelisted_func[fn]
			if fn.__name__ in self.reads_with_post:
				expected = ("GET", "POST", "QUERY")
			elif fn.__name__ in self.reads:
				expected = ("GET", "QUERY")
			else:
				expected = ("POST",)
			self.assertEqual(methods, expected, fn.__name__)

	def get_checked_functions(self):
		return [
			fn
			for fn in whitelisted_functions(self.api_module)
			if not hasattr(fn, "replaced_by") and fn.__name__ not in self.not_checked
		]


class DeprecatedPathRules:
	"""Every moved method in `deprecated_module` is a `moved_to` wrapper that keeps its old path working.

	It names a whitelisted replacement, accepts every HTTP method the replacement accepts,
	and has the same `read_only`. A method moved to a REST route only has to be in `moved`.
	`AgentApiRules` stays on the new module.
	"""

	deprecated_module = None
	moved = frozenset()

	def test_module_has_exactly_its_moved_methods(self):
		names = {
			fn.__name__ for fn in whitelisted_functions(self.deprecated_module) if hasattr(fn, "replaced_by")
		}
		self.assertEqual(names, set(self.moved))

	def test_moved_methods_keep_the_old_path_and_name_a_whitelisted_replacement(self):
		for fn, new_fn in self.get_moved_pairs():
			self.assertEqual(fn.__module__, self.deprecated_module.__name__, fn.__name__)
			self.assertIn(new_fn, frappe.whitelisted, fn.__name__)
			self.assertEqual(inspect.getdoc(fn), f"Deprecated: use {fn.replaced_by}.", fn.__name__)

	def test_moved_methods_keep_the_http_methods_and_read_only_of_the_replacement(self):
		for fn, new_fn in self.get_moved_pairs():
			old_methods = set(frappe.allowed_http_methods_for_whitelisted_func[fn])
			new_methods = set(frappe.allowed_http_methods_for_whitelisted_func[new_fn])
			self.assertLessEqual(new_methods, old_methods, fn.__name__)
			self.assertEqual(
				getattr(fn, "read_only", False), getattr(new_fn, "read_only", False), fn.__name__
			)

	def get_moved_pairs(self):
		for name in sorted(self.moved):
			fn = getattr(self.deprecated_module, name)
			if not is_route(fn.replaced_by):
				yield fn, frappe.get_attr(fn.replaced_by)


class TestRecordApiRules(AgentApiRules, IntegrationTestCase):
	api_module = record
	methods = frozenset(
		{
			"get_assignees",
			"remove_assignees",
			"get_linked_records",
			"unlink_records",
			"delete_records",
			"get_activities",
			"update_record",
			"get_connections",
			"delete_attachment",
			"get_last_activity",
		}
	)
	reads = frozenset({"get_assignees", "get_linked_records", "get_activities", "get_connections"})
	# a list of names does not fit a query string
	reads_with_post = frozenset({"get_last_activity"})

	def test_timeline_is_read_only(self):
		self.assertTrue(getattr(record.get_activities, "read_only", False))

	def test_reads_do_not_write(self):
		deal = create_test_deal(organization="Record API Read Org")
		assign_add({"assign_to": ["crm.user1@example.com"], "doctype": "CRM Deal", "name": deal.name})

		writes = frappe.db.transaction_writes
		self.assertIn("crm.user1@example.com", record.get_assignees("CRM Deal", deal.name))
		linked = record.get_linked_records("CRM Organization", deal.organization)
		self.assertIn(deal.name, [d["reference_docname"] for d in linked])
		self.assertEqual(frappe.db.transaction_writes, writes)


class TestRecordUiRules(AgentApiRules, IntegrationTestCase):
	api_module = record_ui
	methods = frozenset(
		{
			"mark_as_seen",
			"get_link_titles",
			"get_linking_doctypes",
			"get_connection_count",
			"get_my_page_layout",
			"save_my_page_layout",
			"reset_my_page_layout",
			"get_fields_layout",
			"get_sidepanel_sections",
			"save_fields_layout",
			"get_file_uploader_defaults",
		}
	)
	reads = frozenset(
		{
			"get_link_titles",
			"get_linking_doctypes",
			"get_connection_count",
			"get_my_page_layout",
			"get_fields_layout",
			"get_sidepanel_sections",
			"get_file_uploader_defaults",
		}
	)

	def test_reads_are_read_only(self):
		for name in self.reads:
			self.assertTrue(getattr(getattr(record_ui, name), "read_only", False), name)

	def test_file_uploader_defaults_keys_and_types(self):
		defaults = record_ui.get_file_uploader_defaults("CRM Deal")
		self.assertEqual(
			set(defaults),
			{"allowed_file_types", "max_file_size", "max_number_of_files", "make_attachments_public"},
		)
		self.assertIsInstance(defaults["max_file_size"], int)
		self.assertIsInstance(defaults["make_attachments_public"], bool)
		self.assertEqual(crm.api.get_file_uploader_defaults("CRM Deal"), defaults)

	def test_old_uploader_defaults_path_takes_an_empty_doctype(self):
		defaults = crm.api.get_file_uploader_defaults("")
		self.assertIsNone(defaults["max_number_of_files"])
		self.assertFalse(defaults["make_attachments_public"])


class TestRootDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = crm.api
	moved = frozenset(
		{
			"delete_attachment",
			"invite_by_email",
			"get_file_uploader_defaults",
			"get_user_signature",
			"get_unsubscribed_emails",
		}
	)


class TestActivitiesDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = activities
	moved = frozenset({"get_activities"})


class TestDeleteAttachment(IntegrationTestCase):
	def setUp(self):
		self.deal = create_test_deal(organization="Delete Attachment Org")

	def attach(self, file_name):
		return frappe.get_doc(
			doctype="File",
			file_name=file_name,
			content=b"quote",
			attached_to_doctype="CRM Deal",
			attached_to_name=self.deal.name,
			is_private=1,
		).insert()

	def test_deletes_the_file_attached_to_the_record(self):
		file = self.attach("delete-attachment-new.txt")
		record.delete_attachment("CRM Deal", self.deal.name, file.file_url)
		self.assertFalse(frappe.db.exists("File", file.name))

	def test_old_path_maps_docname_to_name(self):
		file = self.attach("delete-attachment-old.txt")
		crm.api.delete_attachment("CRM Deal", self.deal.name, file.file_url)
		self.assertFalse(frappe.db.exists("File", file.name))

	def test_needs_write_on_the_record(self):
		file = self.attach("delete-attachment-reader.txt")
		create_test_user_with_role("delete-attachment-reader@example.com", "CRM Deal")
		frappe.set_user("delete-attachment-reader@example.com")
		try:
			self.assertRaises(
				frappe.PermissionError, record.delete_attachment, "CRM Deal", self.deal.name, file.file_url
			)
		finally:
			frappe.set_user("Administrator")
		self.assertTrue(frappe.db.exists("File", file.name))


class TestGetLinkedRecords(IntegrationTestCase):
	def test_rows_carry_modified_and_status(self):
		deal = create_test_deal(organization="Linked Records Org")
		linked = record.get_linked_records("CRM Organization", deal.organization)
		row = next(d for d in linked if d["reference_docname"] == deal.name)
		self.assertEqual(row["status"], deal.status)
		self.assertTrue(row["modified"])

	def test_title_comes_from_the_doctype_title_field(self):
		industry = frappe.get_doc({"doctype": "CRM Industry", "industry": "Linked Title Industry"})
		industry.insert(ignore_if_duplicate=True)
		lead = frappe.get_doc(
			{"doctype": "CRM Lead", "first_name": "Ada", "last_name": "Byron", "industry": industry.name}
		).insert()
		linked = record.get_linked_records("CRM Industry", industry.name)
		row = next(d for d in linked if d["reference_docname"] == lead.name)
		self.assertEqual(row["title"], "Ada Byron")


class TestGetConnections(IntegrationTestCase):
	def test_groups_records_by_doctype_newest_first(self):
		deal = create_test_deal(organization="Connections Group Org")
		newer = create_test_deal(organization="Connections Group Org")
		groups = record.get_connections("CRM Organization", deal.organization)
		deals = next(group for group in groups if group["doctype"] == "CRM Deal")
		self.assertEqual([r["name"] for r in deals["records"]], [newer.name, deal.name])
		self.assertEqual((deals["count"], deals["count_capped"]), (2, False))
		self.assertEqual(deals["records"][0]["title"], deal.organization)
		self.assertEqual(set(deals), {"doctype", "count", "count_capped", "records"})
		self.assertEqual(set(deals["records"][0]), {"name", "title", "modified", "status"})

	def test_counts_past_the_records_it_returns(self):
		deal = self.make_deals("Connections Count Org", 3)
		self.set_limits(records=1, count=10)
		deals = self.get_deals_group(deal.organization)
		self.assertEqual(len(deals["records"]), 1)
		self.assertEqual((deals["count"], deals["count_capped"]), (3, False))

	def test_caps_the_count_and_says_so(self):
		deal = self.make_deals("Connections Cap Org", 3)
		self.set_limits(records=1, count=2)
		deals = self.get_deals_group(deal.organization)
		self.assertEqual((deals["count"], deals["count_capped"]), (2, True))

	def test_exact_count_is_uncapped(self):
		deal = self.make_deals("Connections Exact Org", 3)
		self.set_limits(records=1, count=2)
		self.assertEqual(record_ui.get_connection_count("CRM Organization", deal.organization, "CRM Deal"), 3)

	def test_exact_count_needs_read_permission_on_the_record(self):
		deal = create_test_deal(organization="Connections Exact Guest Org")
		frappe.set_user("Guest")
		self.addCleanup(frappe.set_user, "Administrator")
		with self.assertRaises(frappe.PermissionError):
			record_ui.get_connection_count("CRM Organization", deal.organization, "CRM Deal")

	def test_exact_count_joins_every_link_field_once(self):
		contact = frappe.get_doc({"doctype": "Contact", "first_name": "Connections Two Links"}).insert()
		for _ in range(2):
			deal = create_test_deal(organization="Connections Two Links Org", contact=contact.name)
			deal.append("contacts", {"contact": contact.name})
			deal.save()
		self.assertEqual(record_ui.get_connection_count("Contact", contact.name, "CRM Deal"), 2)

	def test_titles_a_call_log_by_its_numbers(self):
		deal = create_test_deal(organization="Connections Call Org")
		frappe.get_doc(
			{
				"doctype": "CRM Call Log",
				"id": frappe.generate_hash(length=12),
				"type": "Outgoing",
				"status": "Completed",
				"from": "+911",
				"to": "+912",
				"reference_doctype": "CRM Deal",
				"reference_docname": deal.name,
			}
		).insert()
		groups = {group["doctype"]: group for group in record.get_connections("CRM Deal", deal.name)}
		self.assertEqual(groups["CRM Call Log"]["records"][0]["title"], "Call from +911 to +912")

	def make_deals(self, organization, count):
		deals = [create_test_deal(organization=organization) for _ in range(count)]
		return deals[0]

	def set_limits(self, records, count):
		self.addCleanup(setattr, connections, "RECORD_LIMIT", connections.RECORD_LIMIT)
		self.addCleanup(setattr, connections, "COUNT_LIMIT", connections.COUNT_LIMIT)
		connections.RECORD_LIMIT = records
		connections.COUNT_LIMIT = count

	def get_deals_group(self, organization):
		groups = record.get_connections("CRM Organization", organization)
		return next(group for group in groups if group["doctype"] == "CRM Deal")

	def test_finds_dynamic_links_and_child_table_links(self):
		contact = frappe.get_doc({"doctype": "Contact", "first_name": "Connections Table"}).insert()
		deal = create_test_deal(organization="Connections Table Org")
		deal.append("contacts", {"contact": contact.name})
		deal.save()
		note = frappe.get_doc(
			{
				"doctype": "FCRM Note",
				"title": "n",
				"reference_doctype": "Contact",
				"reference_docname": contact.name,
			}
		).insert()
		groups = {group["doctype"]: group for group in record.get_connections("Contact", contact.name)}
		self.assertEqual([r["name"] for r in groups["CRM Deal"]["records"]], [deal.name])
		self.assertEqual([r["name"] for r in groups["FCRM Note"]["records"]], [note.name])

	def test_lists_only_doctypes_with_records(self):
		industry = frappe.get_doc({"doctype": "CRM Industry", "industry": "Connections Empty Industry"})
		industry.insert(ignore_if_duplicate=True)
		self.assertEqual(record.get_connections("CRM Industry", industry.name), [])

	def test_leaves_out_records_the_user_cannot_read(self):
		deal = create_test_deal(organization="Connections Read Org")
		frappe.set_user(create_test_user_with_role("connections.reader@example.com", "CRM Organization"))
		self.addCleanup(frappe.set_user, "Administrator")
		groups = record.get_connections("CRM Organization", deal.organization)
		self.assertNotIn("CRM Deal", [group["doctype"] for group in groups])

	def test_needs_read_permission_on_the_record(self):
		deal = create_test_deal(organization="Connections Guest Org")
		frappe.set_user("Guest")
		self.addCleanup(frappe.set_user, "Administrator")
		with self.assertRaises(frappe.PermissionError):
			record.get_connections("CRM Deal", deal.name)


class TestGetLinkingDoctypes(IntegrationTestCase):
	def test_contract_keys_and_types(self):
		deal = create_test_deal(organization="Linking Doctypes Org")
		links = record_ui.get_linking_doctypes("CRM Organization", deal.organization)
		self.assertTrue(links)
		for link in links:
			self.assertIsInstance(link["doctype"], str)
			self.assertIsInstance(link["fieldname"], str)
			self.assertLessEqual(set(link), {"doctype", "fieldname", "doctype_fieldname", "table_fieldname"})

	def test_lists_link_fields_on_creatable_doctypes(self):
		deal = create_test_deal(organization="Linking Doctypes Org")
		links = record_ui.get_linking_doctypes("CRM Organization", deal.organization)
		self.assertIn({"doctype": "CRM Deal", "fieldname": "organization"}, links)

	def test_link_in_a_child_table_names_the_table(self):
		contact = frappe.get_doc({"doctype": "Contact", "first_name": "Linking Table"}).insert()
		links = record_ui.get_linking_doctypes("Contact", contact.name)
		self.assertIn(
			{"doctype": "CRM Deal", "fieldname": "contact", "table_fieldname": "contacts"},
			links,
		)

	def test_dynamic_link_names_its_doctype_field(self):
		deal = create_test_deal(organization="Linking Dynamic Org")
		frappe.get_doc(
			{
				"doctype": "FCRM Note",
				"title": "n",
				"reference_doctype": "CRM Deal",
				"reference_docname": deal.name,
			}
		).insert()
		links = record_ui.get_linking_doctypes("CRM Deal", deal.name)
		self.assertIn(
			{
				"doctype": "FCRM Note",
				"fieldname": "reference_docname",
				"doctype_fieldname": "reference_doctype",
			},
			links,
		)

	def test_leaves_out_doctypes_the_user_cannot_create(self):
		create_test_deal(organization="Linking Doctypes Org")
		frappe.set_user("Guest")
		self.addCleanup(frappe.set_user, "Administrator")
		self.assertEqual(get_doctypes_linking_to("CRM Organization"), [])

	def test_needs_read_permission_on_the_record(self):
		deal = create_test_deal(organization="Linking Doctypes Org")
		frappe.set_user("Guest")
		self.addCleanup(frappe.set_user, "Administrator")
		with self.assertRaises(frappe.PermissionError):
			record_ui.get_linking_doctypes("CRM Deal", deal.name)


class TestGetLinkTitles(IntegrationTestCase):
	def test_returns_titles_of_doctypes_that_show_them_in_links(self):
		lead = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Barry", "last_name": "Miles"}).insert()
		deal = create_test_deal(organization="Link Titles Org", lead=lead.name)

		titles = record_ui.get_link_titles("CRM Deal", deal.name)

		self.assertEqual(titles, {f"CRM Lead::{lead.name}": "Barry Miles"})

	def test_a_dynamic_link_to_a_deal_gets_its_organization(self):
		# CRM Deal shows its title field, organization, in Link fields
		deal = create_test_deal(organization="Link Titles Note Org")
		note = frappe.get_doc(
			{
				"doctype": "FCRM Note",
				"title": "Link titles note",
				"reference_doctype": "CRM Deal",
				"reference_docname": deal.name,
			}
		).insert()

		titles = record_ui.get_link_titles("FCRM Note", note.name)

		self.assertEqual(titles[f"CRM Deal::{deal.name}"], "Link Titles Note Org")

	def test_returns_nothing_for_a_record_without_titled_links(self):
		deal = create_test_deal(organization="Link Titles Plain Org")
		self.assertEqual(record_ui.get_link_titles("CRM Deal", deal.name), {})

	def test_leaves_out_fields_the_user_cannot_read(self):
		from frappe.custom.doctype.property_setter.property_setter import make_property_setter

		lead = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Hidden", "last_name": "Lead"}).insert()
		deal = create_test_deal(organization="Link Titles Permlevel Org", lead=lead.name)
		make_property_setter("CRM Deal", "lead", "permlevel", 1, "Int", validate_fields_for_doctype=False)
		frappe.clear_cache(doctype="CRM Deal")
		self.addCleanup(frappe.clear_cache, doctype="CRM Deal")
		user = make_sales_user("link.titles@example.com")
		frappe.share.add_docshare(
			"CRM Deal", deal.name, user, read=1, flags={"ignore_share_permission": True}
		)

		with self.set_user(user):
			self.assertEqual(record_ui.get_link_titles("CRM Deal", deal.name), {})
		self.assertEqual(
			record_ui.get_link_titles("CRM Deal", deal.name), {f"CRM Lead::{lead.name}": "Hidden Lead"}
		)

	def test_needs_read_permission_on_the_record(self):
		deal = create_test_deal(organization="Link Titles Private Org")
		with self.set_user("Guest"), self.assertRaises(frappe.PermissionError):
			record_ui.get_link_titles("CRM Deal", deal.name)


class TestDocDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = doc
	moved = frozenset(
		{
			*REPLACED,
			"get_data",
			"sort_options",
			"get_filterable_fields",
			"get_group_by_fields",
			"get_quick_filters",
			"update_quick_filters",
			"get_fields",
		}
	)


class TestDeprecatedDocMethods(IntegrationTestCase):
	"""The old crm.api.doc paths stay whitelisted and point to their replacements."""

	def test_old_paths_name_their_replacement(self):
		for old, new in REPLACED.items():
			fn = getattr(doc, old)
			module = "crm.api.record.ui" if new == "mark_as_seen" else "crm.api.record"
			replacement = f"{module}.{new}"
			self.assertIn(fn, frappe.whitelisted, old)
			self.assertEqual(fn.replaced_by, replacement)
			self.assertEqual(inspect.getdoc(fn), f"Deprecated: use {replacement}.")
			self.assertIn(frappe.get_attr(replacement), frappe.whitelisted)

	def test_old_paths_still_accept_json_text(self):
		deal = create_test_deal(organization="Record API Old Path Org")
		assign_add({"assign_to": ["crm.user1@example.com"], "doctype": "CRM Deal", "name": deal.name})

		doc.remove_assignments("CRM Deal", deal.name, '["crm.user1@example.com"]')
		self.assertEqual(
			doc.get_assigned_users("CRM Deal", deal.name, "fallback@example.com"), ["fallback@example.com"]
		)

		task = frappe.get_doc(
			doctype="CRM Task",
			title="Old path task",
			reference_doctype="CRM Deal",
			reference_docname=deal.name,
		).insert()
		linked = doc.get_linked_docs_of_document("CRM Deal", deal.name)
		self.assertIn(task.name, [d["reference_docname"] for d in linked])
		items = frappe.as_json([{"doctype": "CRM Task", "docname": task.name}])
		self.assertEqual(doc.remove_linked_doc_reference(items), "success")
		self.assertFalse(frappe.db.get_value("CRM Task", task.name, "reference_docname"))

		doc.add_seen("CRM Deal", deal.name)
		self.assertIn("Administrator", frappe.parse_json(frappe.db.get_value("CRM Deal", deal.name, "_seen")))

		self.assertEqual(doc.delete_bulk_docs("CRM Deal", frappe.as_json([deal.name])), "success")
		self.assertFalse(frappe.db.exists("CRM Deal", deal.name))


class TestUnlinkRecords(IntegrationTestCase):
	def test_returns_only_the_records_it_unlinked(self):
		deal = create_test_deal(organization="Record API Unlink Org")
		task = frappe.get_doc(
			doctype="CRM Task",
			title="Unlink task",
			reference_doctype="CRM Deal",
			reference_docname=deal.name,
		).insert()

		unlinked = record.unlink_records(
			[
				{"doctype": "CRM Task", "docname": task.name},
				{"doctype": "CRM Task", "docname": "missing-task"},
			]
		)

		self.assertEqual(unlinked, [{"doctype": "CRM Task", "docname": task.name}])


def whitelisted_functions(module):
	return [
		fn
		for _, fn in inspect.getmembers(module, inspect.isfunction)
		if fn in frappe.whitelisted and fn.__module__ == module.__name__
	]


def is_json_text(annotation):
	"""A `str` that may also hold a list or dict is JSON text, like `str | list`."""
	if typing.get_origin(annotation) not in (typing.Union, types.UnionType):
		return False
	members = typing.get_args(annotation)
	return str in members and any((typing.get_origin(m) or m) in (list, dict) for m in members)


def make_sales_user(email):
	if not frappe.db.exists("User", email):
		frappe.get_doc({"doctype": "User", "email": email, "first_name": "Link Titles"}).insert()
	user = frappe.get_doc("User", email)
	user.add_roles("Sales User")
	return email
