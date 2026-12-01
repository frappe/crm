from unittest.mock import patch

import frappe
from frappe.utils import get_url

from crm.extends.notification_log import before_insert, get_crm_link
from crm.tests import CRMTestCase as IntegrationTestCase
from crm.tests import load_crm_user_test_records
from crm.tests.test_search_sqlite import SALES_USER

# System Manager only, no Sales role
ADMIN = "crm.desk.admin@example.com"


class TestNotificationLogLink(IntegrationTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		load_crm_user_test_records()
		if not frappe.db.exists("User", ADMIN):
			frappe.get_doc(
				{
					"doctype": "User",
					"email": ADMIN,
					"first_name": "Desk Admin",
					"roles": [{"role": "System Manager"}],
				}
			).insert(ignore_permissions=True)

	def test_crm_link_of_a_built_in_page(self):
		self.assertEqual(get_crm_link("CRM Lead", "CRM-LEAD-0001"), get_url("/crm/leads/CRM-LEAD-0001"))
		self.assertEqual(get_crm_link("CRM Deal", "CRM-DEAL-0001"), get_url("/crm/deals/CRM-DEAL-0001"))

	def test_crm_link_of_a_generic_doctype(self):
		self.assertEqual(get_crm_link("ToDo", "abc 1/2"), get_url("/crm/todo/abc%201%2F2"))

	def test_no_crm_link_for_a_doctype_that_does_not_open_or_a_missing_name(self):
		self.assertIsNone(get_crm_link("FCRM Settings", "FCRM Settings"))
		self.assertIsNone(get_crm_link("CRM Lead", None))

	def test_task_links_to_its_parent_tasks_tab(self):
		parent = frappe._dict(reference_doctype="CRM Deal", reference_docname="CRM-DEAL-0009")
		with patch("frappe.db.get_value", return_value=parent):
			self.assertEqual(get_crm_link("CRM Task", "task-1"), get_url("/crm/deals/CRM-DEAL-0009#tasks"))

		parent = frappe._dict(reference_doctype="ToDo", reference_docname="td-1")
		with patch("frappe.db.get_value", return_value=parent):
			self.assertEqual(get_crm_link("CRM Task", "task-2"), get_url("/crm/todo/td-1#tasks"))

	def test_task_without_parent_links_to_the_tasks_list(self):
		with patch("frappe.db.get_value", return_value=None):
			self.assertEqual(get_crm_link("CRM Task", "task-orphan"), get_url("/crm/tasks"))

	def test_before_insert_sets_crm_link_for_any_doctype(self):
		for doctype, name, path in (
			("CRM Lead", "CRM-LEAD-0002", "/crm/leads/CRM-LEAD-0002"),
			("ToDo", "td-2", "/crm/todo/td-2"),
		):
			doc = log(document_type=doctype, document_name=name)
			before_insert(doc)
			self.assertEqual(doc.link, get_url(path))

	def test_before_insert_preserves_existing_link(self):
		doc = log(link="/custom/link", document_type="CRM Lead", document_name="CRM-LEAD-0003")
		before_insert(doc)
		self.assertEqual(doc.link, "/custom/link")

	def test_before_insert_keeps_desk_link_for_doctypes_that_do_not_open(self):
		doc = log(document_type="FCRM Settings", document_name="FCRM Settings")
		before_insert(doc)
		self.assertIsNone(doc.link)

	def test_crm_doctypes_link_to_crm_for_every_user(self):
		for user in (ADMIN, "Guest", None):
			doc = log(for_user=user, document_type="CRM Lead", document_name="CRM-LEAD-0005")
			before_insert(doc)
			self.assertEqual(doc.link, get_url("/crm/leads/CRM-LEAD-0005"))

	def test_other_doctypes_keep_desk_links_for_users_without_a_sales_role(self):
		"""A System Manager who works in Desk (say on ERPNext) keeps Desk links."""
		for user in (ADMIN, "Guest", None):
			doc = log(for_user=user, document_type="ToDo", document_name="td-3")
			before_insert(doc)
			self.assertIsNone(doc.link)

	def test_before_insert_is_type_agnostic(self):
		"""Covers assign AND unassign: both emit type='Assignment' logs, but the link is
		set purely from the document, so any notification type is handled."""
		for notification_type in ("Assignment", "Share", "Default", None):
			doc = log(type=notification_type, document_type="CRM Deal", document_name="CRM-DEAL-0004")
			before_insert(doc)
			self.assertEqual(doc.link, get_url("/crm/deals/CRM-DEAL-0004"))


def log(**values):
	return frappe._dict({"link": None, "for_user": SALES_USER, **values})
