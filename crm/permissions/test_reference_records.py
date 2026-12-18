# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe.utils.nestedset import rebuild_tree

from crm.permissions.test_org_hierarchy import (
	make_deal,
	make_hierarchy_node,
	make_lead,
	make_user,
)
from crm.tests import CRMTestCase

MANAGER = "manager@refrec.test"
REP = "rep@refrec.test"
PEER = "peer@refrec.test"
OUTSIDER = "outsider@refrec.test"
CREATED_DOCTYPES = (
	"FCRM Note",
	"CRM Task",
	"CRM Call Log",
	"CRM Deal",
	"CRM Lead",
	"CRM Organization",
	"Contact",
	"ToDo",
	"DocShare",
)


class ReferenceRecordTestCase(CRMTestCase):
	"""manager → rep, peer; outsider is a Sales User outside the hierarchy."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		make_user(MANAGER, roles=["Sales Manager"])
		for user in (REP, PEER, OUTSIDER):
			make_user(user, roles=["Sales User"])
		manager = make_hierarchy_node(MANAGER, is_group=1)
		make_hierarchy_node(REP, reports_to=manager.name)
		make_hierarchy_node(PEER, reports_to=manager.name)
		rebuild_tree("CRM Sales Hierarchy")
		cls.hierarchy_was_enabled = frappe.db.get_single_value("FCRM Settings", "enable_sales_hierarchy")
		frappe.db.set_single_value("FCRM Settings", "enable_sales_hierarchy", 1)
		# on version-15 inserting a lead or deal commits, so tests clean up instead of rolling back
		frappe.db.commit()  # fixtures must persist across the committing after_insert hooks  # nosemgrep

	@classmethod
	def tearDownClass(cls):
		users = frappe.get_all("User", {"name": ("like", "%@refrec.test")}, pluck="name")
		frappe.db.delete("CRM Sales Hierarchy", {"user": ("in", users)})
		for user in users:
			frappe.delete_doc("User", user, force=True, ignore_permissions=True)
		frappe.db.set_single_value("FCRM Settings", "enable_sales_hierarchy", cls.hierarchy_was_enabled)
		frappe.db.commit()  # persist teardown cleanup of committed fixtures  # nosemgrep
		super().tearDownClass()

	def setUp(self):
		self.started_at = frappe.utils.now()

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()
		for doctype in CREATED_DOCTYPES:
			frappe.db.delete(doctype, {"creation": (">=", self.started_at)})
		frappe.db.set_single_value("FCRM Settings", "enable_sales_hierarchy", 1)
		frappe.db.commit()  # persist per-test cleanup of committed fixtures  # nosemgrep

	def assertReaders(self, doc, allowed, denied):
		for user in allowed:
			self.assertIn(str(doc.name), self.list_names(doc.doctype, user), user)
			self.assertTrue(frappe.has_permission(doc.doctype, "read", doc.name, user=user), user)
			self.assertTrue(frappe.has_permission(doc.doctype, "write", doc.name, user=user), user)
		for user in denied:
			self.assertNotIn(str(doc.name), self.list_names(doc.doctype, user), user)
			self.assertFalse(frappe.has_permission(doc.doctype, "read", doc.name, user=user), user)
			self.assertFalse(frappe.has_permission(doc.doctype, "write", doc.name, user=user), user)

	def list_names(self, doctype, user):
		frappe.set_user(user)
		try:
			return [str(name) for name in frappe.get_list(doctype, pluck="name", limit_page_length=0)]
		finally:
			frappe.set_user("Administrator")

	def run_as(self, user, method, *args, **kwargs):
		frappe.set_user(user)
		try:
			return method(*args, **kwargs)
		finally:
			frappe.set_user("Administrator")


class TestNotePermissions(ReferenceRecordTestCase):
	def test_note_follows_its_deal(self):
		note = make_note(reference=("CRM Deal", make_deal(REP).name))
		self.assertReaders(note, allowed=[REP, MANAGER], denied=[PEER, OUTSIDER])

	def test_note_follows_its_lead(self):
		note = make_note(reference=("CRM Lead", make_lead(REP).name))
		self.assertReaders(note, allowed=[REP, MANAGER], denied=[PEER, OUTSIDER])

	def test_outsider_cannot_change_or_delete_a_note_on_a_hidden_deal(self):
		note = make_note(reference=("CRM Deal", make_deal(REP).name))
		with self.assertRaises(frappe.PermissionError):
			self.run_as(OUTSIDER, frappe.client.set_value, "FCRM Note", note.name, "content", "changed")
		with self.assertRaises(frappe.PermissionError):
			self.run_as(OUTSIDER, frappe.client.delete, "FCRM Note", note.name)
		self.run_as(REP, frappe.client.delete, "FCRM Note", note.name)
		self.assertFalse(frappe.db.exists("FCRM Note", note.name))

	def test_count_and_value_leave_out_a_note_on_a_hidden_deal(self):
		note = make_note(reference=("CRM Deal", make_deal(REP).name))
		filters = {"name": note.name}
		self.assertEqual(self.run_as(OUTSIDER, frappe.client.get_count, "FCRM Note", filters), 0)
		self.assertEqual(self.run_as(REP, frappe.client.get_count, "FCRM Note", filters), 1)
		self.assertFalse(self.run_as(OUTSIDER, frappe.client.get_value, "FCRM Note", "content", filters))
		self.assertEqual(
			self.run_as(REP, frappe.client.get_value, "FCRM Note", "content", filters)["content"], "secret"
		)

	def test_note_cannot_be_added_to_a_hidden_deal(self):
		deal = make_deal(REP)
		note = {"doctype": "FCRM Note", "title": "x", "reference_doctype": "CRM Deal"}
		with self.assertRaises(frappe.PermissionError):
			self.run_as(OUTSIDER, frappe.client.insert, {**note, "reference_docname": deal.name})
		self.assertTrue(self.run_as(REP, frappe.client.insert, {**note, "reference_docname": deal.name}))

	def test_note_cannot_be_added_to_a_hidden_deal_in_another_case(self):
		deal = make_deal(REP)
		note = {"doctype": "FCRM Note", "title": "x", "reference_doctype": "CRM Deal"}
		with self.assertRaises(frappe.PermissionError):
			self.run_as(OUTSIDER, frappe.client.insert, {**note, "reference_docname": deal.name.lower()})

	def test_note_cannot_be_moved_to_a_hidden_deal(self):
		note = make_note(reference=("CRM Deal", make_deal(OUTSIDER).name), owner=OUTSIDER)
		hidden = make_deal(REP).name
		with self.assertRaises(frappe.PermissionError):
			self.run_as(
				OUTSIDER, frappe.client.set_value, "FCRM Note", note.name, "reference_docname", hidden
			)

	def test_note_on_no_record_belongs_to_its_owner_and_their_managers(self):
		note = make_note(owner=REP)
		self.assertReaders(note, allowed=[REP, MANAGER], denied=[PEER, OUTSIDER])

	def test_note_with_an_empty_name_counts_as_on_no_record(self):
		note = make_note(owner=REP)
		frappe.db.set_value(
			"FCRM Note", note.name, {"reference_doctype": "CRM Deal", "reference_docname": ""}
		)
		self.assertReaders(note, allowed=[REP, MANAGER], denied=[PEER, OUTSIDER])

	def test_note_on_a_contact_or_organization_stays_readable_to_sales_users(self):
		for reference in (("Contact", make_contact()), ("CRM Organization", make_organization())):
			note = make_note(reference=reference)
			self.assertReaders(note, allowed=[REP, PEER, OUTSIDER, MANAGER], denied=[])

	def test_note_filed_under_a_call_log_stays_readable_to_sales_users(self):
		call = make_call_log(caller=REP)
		note = make_note(reference=("CRM Call Log", call.name), owner=REP)
		self.assertReaders(note, allowed=[REP, PEER, OUTSIDER, MANAGER], denied=[])

	def test_note_filed_under_another_doctype_belongs_to_its_owner_and_their_managers(self):
		note = make_note(reference=("User", OUTSIDER), owner=REP)
		self.assertReaders(note, allowed=[REP, MANAGER], denied=[PEER, OUTSIDER])

	def test_placed_sales_manager_does_not_read_notes_outside_their_team(self):
		note = make_note(reference=("CRM Deal", make_deal(OUTSIDER).name))
		self.assertReaders(note, allowed=[OUTSIDER], denied=[MANAGER, REP, PEER])

	def test_note_of_a_call_stays_readable_to_sales_users(self):
		note = make_note()
		call = make_call_log(caller=REP)
		call.link_with_reference_doc("FCRM Note", note.name)
		call.save(ignore_permissions=True)
		self.assertReaders(note, allowed=[REP, PEER, OUTSIDER, MANAGER], denied=[])

	def test_call_does_not_open_a_note_filed_under_a_deal(self):
		note = make_note(reference=("CRM Deal", make_deal(REP).name))
		call = make_call_log(caller=OUTSIDER)
		call.link_with_reference_doc("FCRM Note", note.name)
		call.save(ignore_permissions=True)
		self.assertReaders(note, allowed=[REP], denied=[OUTSIDER])

	def test_legacy_timeline_respects_filing_permissions(self):
		from crm.api.activities import get_activities

		lead = make_lead(OUTSIDER)
		reference = ("CRM Deal", make_deal(REP).name)
		note, task = make_note(reference), make_task(reference)
		call = make_call_log(caller=OUTSIDER, link=("CRM Lead", lead.name))
		for doc in (note, task):
			call.link_with_reference_doc(doc.doctype, doc.name)
		call.save(ignore_permissions=True)
		own = make_note(("CRM Lead", lead.name))

		_, _, notes, tasks, _ = self.run_as(OUTSIDER, get_activities, lead.name)
		self.assertIn(own.name, [row.name for row in notes])
		self.assertNotIn(note.name, [row.name for row in notes])
		self.assertNotIn(str(task.name), [str(row.name) for row in tasks])

	def test_call_cannot_link_a_note_the_user_cannot_read(self):
		hidden = make_note(reference=("CRM Deal", make_deal(REP).name))
		own = make_note(owner=OUTSIDER)
		for values in (
			{"note": hidden.name},
			{"links": [{"link_doctype": "FCRM Note", "link_name": hidden.name}]},
		):
			with self.assertRaises(frappe.PermissionError):
				self.run_as(OUTSIDER, insert_call, OUTSIDER, values)
		self.assertTrue(self.run_as(OUTSIDER, insert_call, OUTSIDER, {"note": own.name}))

	def test_call_cannot_link_a_hidden_note_when_it_is_updated(self):
		hidden = make_note(reference=("CRM Deal", make_deal(REP).name)).name
		call = make_call_log(caller=OUTSIDER, link=("FCRM Note", make_note(owner=OUTSIDER).name))
		row = call.links[0].name
		with self.assertRaises(frappe.PermissionError):
			self.run_as(OUTSIDER, frappe.client.set_value, "Dynamic Link", row, "link_name", hidden)

		values = call.as_dict()
		values["links"].append({"link_doctype": "FCRM Note", "link_name": hidden})
		with self.assertRaises(frappe.PermissionError):
			self.run_as(OUTSIDER, frappe.client.save, values)


class TestTaskPermissions(ReferenceRecordTestCase):
	def test_task_follows_its_deal(self):
		task = make_task(reference=("CRM Deal", make_deal(REP).name))
		self.assertReaders(task, allowed=[REP, MANAGER], denied=[PEER, OUTSIDER])

	def test_assignee_reads_their_task_on_a_hidden_deal(self):
		task = make_task(reference=("CRM Deal", make_deal(REP).name), assigned_to=OUTSIDER)
		self.assertReaders(task, allowed=[REP, MANAGER, OUTSIDER], denied=[PEER])

	def test_task_on_no_record_belongs_to_its_owner_and_their_managers(self):
		task = make_task(owner=PEER)
		self.assertReaders(task, allowed=[PEER, MANAGER], denied=[REP, OUTSIDER])

	def test_task_of_a_call_stays_readable_to_sales_users(self):
		task = make_task()
		call = make_call_log(caller=REP)
		call.link_with_reference_doc("CRM Task", task.name)
		call.save(ignore_permissions=True)
		self.assertReaders(task, allowed=[REP, PEER, OUTSIDER, MANAGER], denied=[])

	def test_call_cannot_link_a_task_the_user_cannot_read(self):
		hidden = make_task(reference=("CRM Deal", make_deal(REP).name))
		links = [{"link_doctype": "CRM Task", "link_name": str(hidden.name)}]
		with self.assertRaises(frappe.PermissionError):
			self.run_as(OUTSIDER, insert_call, OUTSIDER, {"links": links})

	def test_hidden_task_cannot_be_changed_through_a_call(self):
		from crm.integrations.api import add_task_to_call_log

		hidden = make_task(reference=("CRM Deal", make_deal(REP).name))
		call = make_call_log(caller=OUTSIDER)
		values = {"name": hidden.name, "title": "changed"}
		with self.assertRaises(frappe.PermissionError):
			self.run_as(OUTSIDER, add_task_to_call_log, call.name, values)
		self.assertEqual(frappe.db.get_value("CRM Task", hidden.name, "title"), "Task")

		own = self.run_as(OUTSIDER, add_task_to_call_log, call.name, {"title": "Mine"})
		self.run_as(OUTSIDER, add_task_to_call_log, call.name, {"name": own.name, "title": "changed"})
		self.assertEqual(frappe.db.get_value("CRM Task", own.name, "title"), "changed")

	def test_outsider_cannot_delete_a_task_on_a_hidden_deal(self):
		task = make_task(reference=("CRM Deal", make_deal(REP).name))
		with self.assertRaises(frappe.PermissionError):
			self.run_as(OUTSIDER, frappe.client.delete, "CRM Task", task.name)


class TestUnscopedUsers(ReferenceRecordTestCase):
	def test_hierarchy_off_keeps_sales_users_to_their_own_records(self):
		frappe.db.set_single_value("FCRM Settings", "enable_sales_hierarchy", 0)
		note = make_note(reference=("CRM Deal", make_deal(REP).name))
		task = make_task(reference=("CRM Lead", make_lead(REP).name))
		for doc in (note, task):
			self.assertReaders(doc, allowed=[REP, MANAGER], denied=[PEER, OUTSIDER])

	def test_sales_manager_outside_the_tree_and_system_manager_read_everything(self):
		make_user("lone-manager@refrec.test", roles=["Sales Manager"])
		make_user("admin@refrec.test", roles=["System Manager"])
		note = make_note(reference=("CRM Deal", make_deal(REP).name))
		self.assertReaders(note, allowed=["lone-manager@refrec.test", "admin@refrec.test"], denied=[OUTSIDER])


class TestLinkedRecords(ReferenceRecordTestCase):
	def test_linked_records_leave_out_what_the_user_cannot_read(self):
		from crm.api.doc import get_linked_docs_of_document

		organization = make_organization()
		readable, hidden = (make_deal(owner) for owner in (REP, OUTSIDER))
		for deal in (readable, hidden):
			frappe.db.set_value("CRM Deal", deal.name, "organization", organization)
		note = make_note(reference=("CRM Organization", organization))

		linked = self.run_as(REP, get_linked_docs_of_document, "CRM Organization", organization)
		names = {(d["reference_doctype"], str(d["reference_docname"])) for d in linked}
		self.assertIn(("CRM Deal", readable.name), names)
		self.assertIn(("FCRM Note", note.name), names)
		self.assertNotIn(("CRM Deal", hidden.name), names)


def make_note(reference=None, owner=None):
	doc = frappe.get_doc({"doctype": "FCRM Note", "title": "Note", "content": "secret"})
	return insert_as(doc, reference, owner)


def make_task(reference=None, owner=None, assigned_to=None):
	doc = frappe.get_doc({"doctype": "CRM Task", "title": "Task", "assigned_to": assigned_to})
	return insert_as(doc, reference, owner)


def insert_as(doc, reference, owner):
	if reference:
		doc.reference_doctype, doc.reference_docname = reference
	doc.insert(ignore_permissions=True)
	if owner:
		frappe.db.set_value(doc.doctype, doc.name, "owner", owner, update_modified=False)
		doc.owner = owner
	return doc


def make_contact():
	return (
		frappe.get_doc({"doctype": "Contact", "first_name": "Someone"}).insert(ignore_permissions=True).name
	)


def make_organization():
	organization = frappe.get_doc(
		{"doctype": "CRM Organization", "organization_name": f"Org {frappe.generate_hash(length=6)}"}
	)
	return organization.insert(ignore_permissions=True).name


def make_call_log(caller=None, receiver=None, reference=None, link=None):
	doc = frappe.get_doc(
		{
			"doctype": "CRM Call Log",
			"id": frappe.generate_hash(length=12),
			"from": "+911234567890",
			"to": "+919876543210",
			"type": "Outgoing",
			"status": "Completed",
			"caller": caller,
			"receiver": receiver,
		}
	)
	if reference:
		doc.reference_doctype, doc.reference_docname = reference
	if link:
		doc.append("links", {"link_doctype": link[0], "link_name": link[1]})
	return doc.insert(ignore_permissions=True)


def insert_call(caller, values):
	call = frappe.get_doc(
		{
			"doctype": "CRM Call Log",
			"id": frappe.generate_hash(length=12),
			"from": "+911234567890",
			"to": "+919876543210",
			"type": "Outgoing",
			"status": "Completed",
			"caller": caller,
			**values,
		}
	)
	return call.insert()
