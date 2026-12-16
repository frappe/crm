# Copyright (c) 2025, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

import frappe
from frappe.client import get as client_get
from frappe.client import get_list as client_get_list
from frappe.tests import IntegrationTestCase
from frappe.utils.password import get_decrypted_password

from crm.lead_syncing.doctype.lead_sync_source.facebook import create_facebook_page_in_db
from crm.patches.v1_0 import encrypt_facebook_page_tokens

# On IntegrationTestCase, the doctype test records and all
# link-field test record dependencies are recursively loaded
# Use these module variables to add/remove to/from that list
EXTRA_TEST_RECORD_DEPENDENCIES = []  # eg. ["User"]
IGNORE_TEST_RECORD_DEPENDENCIES = []  # eg. ["User"]

PAGE_ID = "test-page-51207"
TOKEN = "EAAB-page-token-51207"
MANAGER = "facebook.page.manager@example.com"


class IntegrationTestFacebookPage(IntegrationTestCase):
	def setUp(self):
		make_user(MANAGER, "Sales User", "Sales Manager")
		create_facebook_page_in_db(
			{"name": "Test Page", "id": PAGE_ID, "category": "Business", "access_token": TOKEN},
			{"id": "test-account"},
		)

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def test_sales_manager_gets_a_masked_token(self):
		frappe.set_user(MANAGER)

		self.assertNotIn(TOKEN, frappe.as_json(client_get("Facebook Page", PAGE_ID)))
		rows = client_get_list("Facebook Page", fields=["name", "access_token"], filters={"name": PAGE_ID})
		self.assertNotIn(TOKEN, frappe.as_json(rows))

	def test_token_is_stored_encrypted(self):
		self.assertNotEqual(frappe.db.get_value("Facebook Page", PAGE_ID, "access_token"), TOKEN)
		self.assertEqual(frappe.get_doc("Facebook Page", PAGE_ID).get_password("access_token"), TOKEN)

	def test_patch_encrypts_a_plain_token(self):
		frappe.db.delete("__Auth", {"doctype": "Facebook Page", "name": PAGE_ID})
		frappe.db.set_value("Facebook Page", PAGE_ID, "access_token", TOKEN, update_modified=False)

		encrypt_facebook_page_tokens.execute()
		encrypt_facebook_page_tokens.execute()

		self.assertEqual(frappe.db.get_value("Facebook Page", PAGE_ID, "access_token"), "*" * len(TOKEN))
		self.assertEqual(get_decrypted_password("Facebook Page", PAGE_ID, "access_token"), TOKEN)

	def test_patch_masks_tokens_of_deleted_pages(self):
		deleted = frappe.get_doc(
			{
				"doctype": "Deleted Document",
				"deleted_doctype": "Facebook Page",
				"deleted_name": "test-page-deleted",
				"data": frappe.as_json({"name": "test-page-deleted", "access_token": TOKEN}),
			}
		).insert(ignore_permissions=True)

		encrypt_facebook_page_tokens.execute()
		encrypt_facebook_page_tokens.execute()

		data = frappe.parse_json(frappe.db.get_value("Deleted Document", deleted.name, "data"))
		self.assertEqual(data["access_token"], "*" * len(TOKEN))
		self.assertEqual(data["name"], "test-page-deleted")

	def test_patch_masks_tokens_in_page_history(self):
		version = frappe.get_doc(
			{
				"doctype": "Version",
				"ref_doctype": "Facebook Page",
				"docname": PAGE_ID,
				"data": frappe.as_json({"changed": [["access_token", "old-token-51207", TOKEN]]}),
			}
		).insert(ignore_permissions=True)

		encrypt_facebook_page_tokens.execute()
		encrypt_facebook_page_tokens.execute()

		data = frappe.db.get_value("Version", version.name, "data")
		self.assertNotIn(TOKEN, data)
		self.assertNotIn("old-token-51207", data)
		self.assertIn("access_token", data)


def make_user(email, *roles):
	if not frappe.db.exists("User", email):
		frappe.get_doc(
			{"doctype": "User", "email": email, "first_name": email.split("@")[0], "send_welcome_email": 0}
		).insert(ignore_permissions=True)
	frappe.get_doc("User", email).add_roles(*roles)
	return email
