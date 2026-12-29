from unittest.mock import patch

import frappe

from crm.api import email
from crm.fcrm.doctype.crm_deal.test_crm_deal import create_test_deal
from crm.tests import CRMTestCase


def make_user(email):
	if not frappe.db.exists("User", email):
		frappe.get_doc(doctype="User", email=email, first_name="Reader", send_welcome_email=0).insert()
	return email


class TestCopyEmailAttachments(CRMTestCase):
	def setUp(self):
		self.deal = create_test_deal(organization="Forward Attachments Org")
		self.email = frappe.get_doc(
			doctype="Communication",
			communication_medium="Email",
			sent_or_received="Received",
			subject="Signed quote",
			sender="lena@example.com",
			content="<p>Attached.</p>",
			reference_doctype="CRM Deal",
			reference_name=self.deal.name,
		).insert(ignore_permissions=True)
		self.file = frappe.get_doc(
			doctype="File",
			file_name="quote.txt",
			content=b"Signed quote",
			is_private=1,
			attached_to_doctype="Communication",
			attached_to_name=self.email.name,
		).insert(ignore_permissions=True)
		# the user's own email: a file they uploaded to the deal goes out with it
		self.sent = frappe.get_doc(
			doctype="Communication",
			communication_medium="Email",
			sent_or_received="Sent",
			subject="Proposal",
			content="<p>Proposal attached.</p>",
			reference_doctype="CRM Deal",
			reference_name=self.deal.name,
		).insert(ignore_permissions=True)
		self.sent_file = frappe.get_doc(
			doctype="File",
			file_name="proposal.txt",
			content=b"Proposal",
			is_private=1,
			attached_to_doctype="Communication",
			attached_to_name=self.sent.name,
		).insert(ignore_permissions=True)
		frappe.db.set_value("Communication", self.sent.name, "owner", "forward-sales@example.com")
		frappe.db.set_value("File", self.sent_file.name, "owner", "forward-sales@example.com")

	def test_returns_copies_that_belong_to_no_record(self):
		result = email.copy_email_attachments(self.email.name)
		self.assertEqual(set(result), {"attachments", "left_out"})
		self.assertEqual(result["left_out"], [])
		copies = result["attachments"]
		self.assertEqual([set(copy) for copy in copies], [{"name", "file_name", "file_url", "file_type"}])
		copy = frappe.get_doc("File", copies[0]["name"])
		self.assertEqual(
			(copy.file_url, copy.is_private, copy.owner), (self.file.file_url, 1, "Administrator")
		)
		self.assertNotEqual(copy.name, self.file.name)
		self.assertFalse(copy.attached_to_doctype)
		self.assertFalse(
			frappe.db.exists("File", {"attached_to_doctype": "CRM Deal", "attached_to_name": self.deal.name})
		)

	def test_deleting_a_copy_keeps_the_email_file(self):
		copy = email.copy_email_attachments(self.email.name)["attachments"][0]
		frappe.delete_doc("File", copy["name"])
		# the bytes go only after commit
		frappe.db.after_commit.run()
		self.assertTrue(frappe.db.exists("File", self.file.name))
		self.assertTrue(frappe.get_doc("File", self.file.name).exists_on_disk())

	def test_an_email_without_attachments_gives_none(self):
		frappe.delete_doc("File", self.file.name)
		self.assertEqual(email.copy_email_attachments(self.email.name), {"attachments": [], "left_out": []})

	def test_a_sales_user_can_take_a_copy_off_the_draft(self):
		frappe.set_user(self.make_sales_manager())
		try:
			copy = email.copy_email_attachments(self.sent.name)["attachments"][0]
			frappe.delete_doc("File", copy["name"])
		finally:
			frappe.set_user("Administrator")
		self.assertTrue(frappe.db.exists("File", self.sent_file.name))

	def test_leaves_out_a_private_file_the_user_may_not_open(self):
		# Frappe lets only the email's owner and email users open a received email's files
		frappe.set_user(self.make_sales_manager())
		try:
			result = email.copy_email_attachments(self.email.name)
		finally:
			frappe.set_user("Administrator")
		file_name = frappe.db.get_value("File", {"attached_to_name": self.email.name}, "file_name")
		self.assertEqual(result, {"attachments": [], "left_out": [file_name]})

	def make_sales_manager(self):
		user = make_user("forward-sales@example.com")
		frappe.get_doc("User", user).add_roles("Sales Manager")
		return user

	def test_leaves_out_a_file_whose_bytes_are_gone(self):
		frappe.db.set_value("File", self.file.name, "file_url", "/private/files/gone-quote.txt")
		result = email.copy_email_attachments(self.email.name)
		file_name = frappe.db.get_value("File", {"attached_to_name": self.email.name}, "file_name")
		self.assertEqual(result, {"attachments": [], "left_out": [file_name]})

	def test_leaves_out_files_past_the_limit(self):
		with patch.object(email, "MAX_FORWARD_ATTACHMENTS", 0):
			result = email.copy_email_attachments(self.email.name)
		file_name = frappe.db.get_value("File", {"attached_to_name": self.email.name}, "file_name")
		self.assertEqual(result, {"attachments": [], "left_out": [file_name]})

	def test_an_email_on_no_record_raises(self):
		frappe.db.set_value(
			"Communication", self.email.name, {"reference_doctype": None, "reference_name": None}
		)
		with self.assertRaises(frappe.ValidationError):
			email.copy_email_attachments(self.email.name)

	def test_a_missing_email_raises(self):
		with self.assertRaises(frappe.DoesNotExistError):
			email.copy_email_attachments("no-such-email")

	def test_needs_access_to_the_email(self):
		frappe.set_user(make_user("forward-reader@example.com"))
		try:
			with self.assertRaises(frappe.PermissionError):
				email.copy_email_attachments(self.email.name)
		finally:
			frappe.set_user("Administrator")
