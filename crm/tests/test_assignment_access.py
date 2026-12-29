import json

import frappe
from frappe.desk.form.assign_to import _add
from frappe.handler import execute_cmd
from frappe.tests import IntegrationTestCase

from crm.api.record import remove_assignees
from crm.permissions.test_org_hierarchy import make_user

OWNER = "crm.assign.owner@example.com"
READER = "crm.assign.reader@example.com"
COLLEAGUE = "crm.assign.colleague@example.com"
MANAGER = "crm.assign.manager@example.com"
ASSIGN = "frappe.desk.form.assign_to."


class TestAssignmentNeedsWrite(IntegrationTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		for user in (OWNER, READER, COLLEAGUE):
			make_user(user, roles=["Sales User"])
		make_user(MANAGER, roles=["Sales Manager"])
		frappe.db.set_single_value("FCRM Settings", "enable_sales_hierarchy", 0)
		for user in (OWNER, READER, MANAGER):
			frappe.db.set_value("User", user, "bulk_actions", 1)
			frappe.clear_document_cache("User", user)

	def setUp(self):
		frappe.set_user("Administrator")
		self.records = [self.make_shared("CRM Lead"), self.make_shared("CRM Deal")]

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.local.form_dict = frappe._dict()

	def make_shared(self, doctype):
		"""A record of OWNER's that READER may only read."""
		if doctype == "CRM Lead":
			doc = frappe.get_doc(doctype=doctype, first_name="Shared", lead_owner=OWNER)
		else:
			name = frappe.generate_hash()
			organization = frappe.get_doc(doctype="CRM Organization", organization_name=name).insert()
			doc = frappe.get_doc(doctype=doctype, organization=organization.name, deal_owner=OWNER)
		doc.insert()
		frappe.share.add_docshare(doctype, doc.name, READER, read=1)
		return doc

	def request(self, user, method, **params):
		frappe.set_user(user)
		frappe.local.form_dict = frappe._dict(params)
		return execute_cmd(ASSIGN + method)

	def assertAssigned(self, doc, user, assigned=True):
		filters = {
			"reference_type": doc.doctype,
			"reference_name": doc.name,
			"allocated_to": user,
			"status": "Open",
		}
		self.assertEqual(bool(frappe.db.exists("ToDo", filters)), assigned)

	def assertRefused(self, method, **params):
		with self.assertRaises(frappe.PermissionError):
			self.request(READER, method, **params)

	def test_reader_cannot_assign_anyone(self):
		for doc in self.records:
			for user in (READER, COLLEAGUE):
				with self.subTest(doctype=doc.doctype, user=user):
					params = {"doctype": doc.doctype, "name": doc.name, "assign_to": json.dumps([user])}
					self.assertRefused("add", **params)
					self.assertRefused("add", args=params)
					self.assertRefused("add", **params, assignment_rule="Any rule")
					self.assertRefused("add", **{**params, "doctype": doc.doctype.lower()})
					self.assertAssigned(doc, user, False)
			self.assertTrue(frappe.has_permission(doc.doctype, "read", doc.name, user=READER))
			self.assertFalse(frappe.has_permission(doc.doctype, "write", doc.name, user=READER))

	def test_one_unwritable_record_stops_a_bulk_assignment(self):
		frappe.set_user("Administrator")
		own = frappe.get_doc(doctype="CRM Lead", first_name="Own", lead_owner=READER).insert()
		lead = self.records[0]
		params = {"doctype": "CRM Lead", "assign_to": json.dumps([COLLEAGUE])}
		self.assertRefused("add_multiple", name=json.dumps([own.name, lead.name]), **params)
		self.assertAssigned(own, COLLEAGUE, False)

		self.request(READER, "add_multiple", name=json.dumps([own.name]), **params)
		self.assertAssigned(own, COLLEAGUE)

	def test_reader_cannot_unassign(self):
		for doc in self.records:
			with self.subTest(doctype=doc.doctype):
				self.assertAssigned(doc, OWNER)
				self.assertRefused("remove", doctype=doc.doctype, name=doc.name, assign_to=OWNER)
				self.assertRefused("remove_multiple", doctype=doc.doctype, names=json.dumps([doc.name]))
				with self.assertRaises(frappe.PermissionError):
					remove_assignees(doc.doctype, doc.name, [OWNER])
				self.assertAssigned(doc, OWNER)

	def test_users_who_can_edit_assign_and_unassign(self):
		for user in (OWNER, MANAGER):
			for doc in self.records:
				with self.subTest(user=user, doctype=doc.doctype):
					record = {"doctype": doc.doctype, "name": doc.name}
					self.request(user, "add", **record, assign_to=json.dumps([COLLEAGUE]))
					self.assertAssigned(doc, COLLEAGUE)
					self.request(user, "remove", **record, assign_to=COLLEAGUE)
					self.assertAssigned(doc, COLLEAGUE, False)

	def test_assignee_can_remove_themselves(self):
		doc = self.records[0]
		record = {"doctype": doc.doctype, "name": doc.name}
		self.request(OWNER, "add", **record, assign_to=json.dumps([COLLEAGUE]))
		self.request(COLLEAGUE, "remove", **record, assign_to=COLLEAGUE)
		self.assertAssigned(doc, COLLEAGUE, False)

	def test_automatic_assignment_needs_no_write_access(self):
		"""Assignment rules and a new record's owner assign for whoever saves it, such as a guest."""
		doc = self.records[0]
		frappe.set_user("Guest")
		_add({"doctype": doc.doctype, "name": doc.name, "assign_to": [COLLEAGUE]}, ignore_permissions=True)
		self.assertAssigned(doc, COLLEAGUE)

	def test_other_doctypes_keep_frappes_rule(self):
		note = frappe.get_doc(doctype="Note", title=frappe.generate_hash(), public=1).insert()
		self.request(READER, "add", doctype="Note", name=note.name, assign_to=json.dumps([READER]))
		self.assertAssigned(note, READER)
