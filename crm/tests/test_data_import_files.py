# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

import frappe
from frappe.core.doctype.data_import.data_import import get_preview_from_template
from frappe.handler import run_doc_method
from frappe.permissions import add_permission, update_permission_property

from crm.tests import CRMTestCase

USER = "import-files-user@example.com"
OTHER = "import-files-other@example.com"


class TestDataImportFiles(CRMTestCase):
	def setUp(self):
		frappe.set_user("Administrator")
		# by default only an administrator imports; a site can give the right to other roles
		update_permission_property("CRM Lead", "Sales User", 0, "import", 1)
		add_permission("Data Import", "Sales User", 0)
		for right in ("write", "create"):
			update_permission_property("Data Import", "Sales User", 0, right, 1)
		self.user, self.other = make_importer(USER), make_importer(OTHER)

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()
		for doctype in ("CRM Lead", "Data Import"):
			frappe.clear_cache(doctype=doctype)

	def test_a_file_the_user_cannot_read_is_not_previewed(self):
		loose = make_file("Administrator")
		theirs = make_file(self.other)
		data_import = make_import(self.user)
		for url in (loose, theirs, loose.upper(), "/etc/hosts", "/no/such/file.csv"):
			for source in ("import_file", "google_sheets_url"):
				with self.subTest(url=url, source=source):
					with self.assertRaises(frappe.PermissionError):
						get_preview_from_template(data_import.name, **{source: url})
					with self.assertRaises(frappe.PermissionError):
						run_doc_method(
							"get_preview_from_template",
							dt="Data Import",
							dn=data_import.name,
							args={source: url},
						)

	def test_a_file_the_user_cannot_read_is_not_saved_on_an_import(self):
		data_import = make_import(self.user)
		data_import.import_file = make_file("Administrator")
		frappe.set_user(self.user)
		with self.assertRaises(frappe.PermissionError):
			data_import.save()

	def test_the_users_own_file_still_imports(self):
		url = make_file(self.user)
		data_import = make_import(self.user, import_file=url)
		self.assertEqual(data_import.payload_count, 1)
		self.assertIn("Ada", frappe.as_json(get_preview_from_template(data_import.name)))


def make_importer(email):
	name = frappe.db.get_value("User", {"email": email})
	if name:
		return name
	user = {"doctype": "User", "email": email, "first_name": "Import", "roles": [{"role": "Sales User"}]}
	return frappe.get_doc(user).insert(ignore_permissions=True).name


def make_import(user, **values):
	frappe.set_user(user)
	return frappe.get_doc(
		{
			"doctype": "Data Import",
			"reference_doctype": "CRM Lead",
			"import_type": "Insert New Records",
			**values,
		}
	).insert()


def make_file(user, attached_to=None) -> str:
	frappe.set_user(user)
	# files with the same content share one URL
	email = f"{frappe.generate_hash(length=8)}@example.com"
	file = {
		"doctype": "File",
		"file_name": f"{frappe.generate_hash(length=8)}.csv",
		"is_private": 1,
		"content": f"First Name,Email\nAda,{email}\n",
	}
	if attached_to:
		file |= {"attached_to_doctype": attached_to.doctype, "attached_to_name": attached_to.name}
	return frappe.get_doc(file).insert().file_url
