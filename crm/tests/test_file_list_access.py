import frappe
from frappe.tests import IntegrationTestCase

from crm.permissions.test_org_hierarchy import make_deal, make_lead, make_user

REP = "file-list-rep@example.com"
PEER = "file-list-peer@example.com"
MANAGER = "file-list-manager@example.com"


class TestFileListAccess(IntegrationTestCase):
	"""The File list shows a record's files only to those who can read the record."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		make_user(REP, roles=["Sales User"])
		make_user(PEER, roles=["Sales User"])
		make_user(MANAGER, roles=["Sales Manager"])

	def tearDown(self):
		frappe.set_user("Administrator")

	def attach(self, doctype, name, owner="Administrator", is_private=1):
		file = frappe.get_doc(
			doctype="File",
			file_name=f"{frappe.generate_hash(length=8)}.txt",
			content=frappe.generate_hash(),
			attached_to_doctype=doctype,
			attached_to_name=name,
			is_private=is_private,
		).insert(ignore_permissions=True)
		file.db_set("owner", owner)
		return file.name

	def can_list(self, user, file):
		with self.set_user(user):
			return bool(frappe.get_list("File", filters={"name": file}))

	def test_files_follow_their_lead_or_deal(self):
		for record in (make_lead(REP), make_deal(REP)):
			for is_private in (1, 0):
				with self.subTest(doctype=record.doctype, is_private=is_private):
					file = self.attach(record.doctype, record.name, is_private=is_private)
					self.assertTrue(self.can_list(REP, file))
					self.assertTrue(self.can_list(MANAGER, file))
					self.assertFalse(self.can_list(PEER, file))

	def test_files_follow_the_note_of_a_hidden_deal(self):
		note = frappe.get_doc(
			doctype="FCRM Note",
			title="Pricing",
			reference_doctype="CRM Deal",
			reference_docname=make_deal(REP).name,
		).insert(ignore_permissions=True)
		file = self.attach("FCRM Note", note.name)
		self.assertTrue(self.can_list(REP, file))
		self.assertFalse(self.can_list(PEER, file))

	def test_files_follow_their_data_import(self):
		data_import = frappe.get_doc(
			doctype="Data Import", reference_doctype="CRM Lead", import_type="Insert New Records"
		).insert(ignore_permissions=True)
		data_import.db_set("owner", REP)
		file = self.attach("Data Import", data_import.name)
		self.assertTrue(self.can_list(REP, file))
		self.assertFalse(self.can_list(PEER, file))

	def test_a_shared_deal_shows_its_files(self):
		deal = make_deal(REP)
		file = self.attach("CRM Deal", deal.name)
		frappe.share.add("CRM Deal", deal.name, PEER, read=1, flags={"ignore_share_permission": True})
		self.assertTrue(self.can_list(PEER, file))

	def test_own_and_shared_files_stay_listed(self):
		deal = make_deal(REP).name
		self.assertTrue(self.can_list(PEER, self.attach("CRM Deal", deal, owner=PEER)))
		shared = self.attach("CRM Deal", deal)
		frappe.share.add("File", shared, PEER, read=1, flags={"ignore_share_permission": True})
		self.assertTrue(self.can_list(PEER, shared))

	def test_files_on_nothing_keep_frappe_rules(self):
		self.assertTrue(self.can_list(PEER, self.attach(None, None, owner=PEER)))
		self.assertTrue(self.can_list(PEER, self.attach(None, None, is_private=0)))
		self.assertFalse(self.can_list(PEER, self.attach(None, None)))
