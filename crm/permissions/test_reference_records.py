# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import random

import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils.nestedset import rebuild_tree

from crm.permissions.reference_records import WhatsAppMessageScope
from crm.permissions.test_org_hierarchy import (
	make_call_log,
	make_deal,
	make_hierarchy_node,
	make_lead,
	make_user,
)
from crm.tests import requires_whatsapp

MANAGER = "manager@refrec.test"
REP = "rep@refrec.test"
PEER = "peer@refrec.test"
OUTSIDER = "outsider@refrec.test"


class ReferenceRecordTestCase(IntegrationTestCase):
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
		frappe.db.set_single_value("FCRM Settings", "enable_sales_hierarchy", 1)

	def setUp(self):
		frappe.db.savepoint("test_reference_records")

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback(save_point="test_reference_records")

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

	def test_outsider_cannot_change_a_note_on_a_hidden_deal(self):
		note = make_note(reference=("CRM Deal", make_deal(REP).name))
		with self.assertRaises(frappe.PermissionError):
			self.run_as(OUTSIDER, frappe.client.set_value, "FCRM Note", note.name, "content", "changed")

	def test_note_cannot_be_added_to_a_hidden_deal(self):
		deal = make_deal(REP)
		note = {"doctype": "FCRM Note", "title": "x", "reference_doctype": "CRM Deal"}
		with self.assertRaises(frappe.PermissionError):
			self.run_as(OUTSIDER, frappe.client.insert, {**note, "reference_docname": deal.name})
		self.assertTrue(self.run_as(REP, frappe.client.insert, {**note, "reference_docname": deal.name}))

	def test_note_cannot_be_moved_to_a_hidden_deal(self):
		note = make_note(reference=("CRM Deal", make_deal(OUTSIDER).name), owner=OUTSIDER)
		with self.assertRaises(frappe.PermissionError):
			self.run_as(
				OUTSIDER,
				frappe.client.set_value,
				"FCRM Note",
				note.name,
				"reference_docname",
				make_deal(REP).name,
			)

	def test_note_on_no_record_belongs_to_its_owner_and_their_managers(self):
		note = make_note(owner=REP)
		self.assertReaders(note, allowed=[REP, MANAGER], denied=[PEER, OUTSIDER])

	def test_note_of_a_call_follows_the_call(self):
		note = make_note()
		call = make_call_log(caller=REP)
		call.link_with_reference_doc("FCRM Note", note.name)
		call.save(ignore_permissions=True)
		self.assertReaders(note, allowed=[REP, MANAGER], denied=[PEER, OUTSIDER])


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

	def test_task_of_a_call_follows_the_call(self):
		task = make_task()
		call = make_call_log(caller=REP)
		call.link_with_reference_doc("CRM Task", task.name)
		call.save(ignore_permissions=True)
		self.assertReaders(task, allowed=[REP, MANAGER], denied=[PEER, OUTSIDER])


@requires_whatsapp
class TestWhatsAppMessagePermissions(ReferenceRecordTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		from crm.api.whatsapp import add_roles

		add_roles()

	def test_message_follows_its_deal(self):
		message = make_message(reference=("CRM Deal", make_deal(REP).name))
		self.assertReaders(message, allowed=[REP, MANAGER], denied=[PEER, OUTSIDER])

	def test_message_in_a_conversation_of_a_readable_deal(self):
		deal = make_deal(REP)
		unfiled = make_message()
		profile = frappe.get_doc("WA Profile", unfiled.to)
		profile.append("links", {"link_doctype": "CRM Deal", "link_name": deal.name})
		profile.save(ignore_permissions=True)
		self.assertReaders(unfiled, allowed=[REP, MANAGER], denied=[PEER, OUTSIDER])

	def test_message_on_no_record_is_hidden_from_sales_users(self):
		message = make_message()
		self.assertReaders(message, allowed=[], denied=[REP, PEER, OUTSIDER])

	def test_users_without_a_sales_role_are_left_to_other_apps(self):
		make_user("agent@refrec.test")
		self.assertTrue(WhatsAppMessageScope("agent@refrec.test").is_unrestricted)
		self.assertFalse(WhatsAppMessageScope(OUTSIDER).is_unrestricted)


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


def make_message(reference=None):
	account = frappe.get_doc(
		{
			"doctype": "WA Account",
			"account_name": f"_Test Scope {frappe.generate_hash(length=5)}",
			"app": "crm",
			"status": "Active",
			"phone_id": frappe.generate_hash(length=8),
		}
	).insert()
	profile = frappe.get_doc(
		{
			"doctype": "WA Profile",
			"whatsapp_account": account.name,
			"phone_number": f"+91987{random.randint(1000000, 9999999)}",
		}
	).insert()
	doc = frappe.get_doc(
		{
			"doctype": "WA Message",
			"direction": "Incoming",
			"status": "Sent",
			"whatsapp_account": account.name,
			"to": profile.name,
			"message": "secret",
		}
	)
	if reference:
		doc.reference_doctype, doc.reference_docname = reference
	return doc.insert(ignore_permissions=True)
