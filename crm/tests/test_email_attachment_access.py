import frappe
from frappe.core.doctype.file.utils import find_file_by_url
from frappe.utils.nestedset import rebuild_tree

from crm.permissions.test_org_hierarchy import make_deal, make_hierarchy_node, make_lead, make_user
from crm.tests import CRMTestCase

MANAGER = "attach-manager@example.com"
REP = "attach-rep@example.com"
PEER = "attach-peer@example.com"
OUTSIDER = "attach-outsider@example.com"
NO_SALES_ROLE = "attach-nosales@example.com"
# sent from a mailbox no test user owns, so owning the email or its file never decides
SENDER = "attach-sender@example.com"


class TestEmailAttachmentAccess(CRMTestCase):
	"""Whoever can read a lead or deal opens the files of its emails; no one else does."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		cls.addClassCleanup(frappe.set_user, frappe.session.user)
		frappe.set_user("crm.admin@example.com")
		make_user(MANAGER, roles=["Sales Manager"])
		make_user(REP, roles=["Sales User"])
		make_user(PEER, roles=["Sales User"])
		make_user(OUTSIDER, roles=["Sales Manager"])
		make_user(NO_SALES_ROLE)

	def setUp(self):
		super().setUp()
		self.addCleanup(frappe.set_user, frappe.session.user)
		frappe.set_user("crm.admin@example.com")
		self.lead = make_lead(REP)
		self.received = make_email("CRM Lead", self.lead.name, "Received", "received-quote.txt")
		self.sent = make_email("CRM Lead", self.lead.name, "Sent", "sent-proposal.txt", owner=SENDER)

	def test_record_readers_open_received_and_sent_email_files(self):
		for user in (REP, MANAGER):
			for file in (self.received, self.sent):
				with self.subTest(user=user, file=file.file_name):
					self.assertTrue(can_open(user, file))

	def test_users_who_cannot_read_the_record_get_nothing(self):
		for user in (PEER, NO_SALES_ROLE):
			for file in (self.received, self.sent):
				with self.subTest(user=user, file=file.file_name):
					self.assertFalse(can_open(user, file))

	def test_deal_email_files_follow_the_deal(self):
		deal = make_deal(REP)
		file = make_email("CRM Deal", deal.name, "Received", "deal-contract.txt")
		self.assertTrue(can_open(REP, file))
		self.assertFalse(can_open(PEER, file))

	def test_hierarchy_scopes_a_placed_manager(self):
		enable_hierarchy()
		self.assertTrue(can_open(MANAGER, self.received))
		self.assertTrue(can_open(REP, self.received))
		self.assertFalse(can_open(PEER, self.received))
		outsider_lead = make_lead(OUTSIDER)
		file = make_email("CRM Lead", outsider_lead.name, "Received", "outside-quote.txt")
		self.assertFalse(can_open(MANAGER, file))
		# a Sales Manager outside the tree reads every lead, as without the hierarchy
		self.assertTrue(can_open(OUTSIDER, self.received))

	def test_emails_on_other_doctypes_keep_frappe_rules(self):
		todo = frappe.get_doc(doctype="ToDo", description="Call back", allocated_to=REP).insert(
			ignore_permissions=True
		)
		file = make_email("ToDo", todo.name, "Received", "todo-note.txt")
		self.assertFalse(can_open(REP, file))

	def test_non_email_communications_keep_frappe_rules(self):
		frappe.db.set_value("Communication", self.received.attached_to_name, "communication_medium", "Phone")
		self.assertFalse(can_open(REP, self.received))

	def test_missing_record_denies_access(self):
		frappe.db.set_value("Communication", self.received.attached_to_name, "reference_name", "missing-lead")
		self.assertFalse(can_open(REP, self.received))


def make_email(doctype, name, sent_or_received, file_name, owner="crm.admin@example.com"):
	"""A Communication on the record with one private File; returns the File."""
	email = frappe.get_doc(
		doctype="Communication",
		communication_medium="Email",
		sent_or_received=sent_or_received,
		subject=file_name,
		sender="lena@example.com",
		content="<p>Attached.</p>",
		reference_doctype=doctype,
		reference_name=name,
	).insert(ignore_permissions=True)
	frappe.db.set_value("Communication", email.name, "owner", owner)
	return attach_file(email.name, file_name, owner)


def attach_file(communication, file_name, owner):
	"""Attach a distinct private file to the test email."""
	file = frappe.get_doc(
		doctype="File",
		file_name=file_name,
		content=frappe.generate_hash(length=24).encode(),
		is_private=1,
		attached_to_doctype="Communication",
		attached_to_name=communication,
	).insert(ignore_permissions=True)
	frappe.db.set_value("File", file.name, "owner", owner)
	return file


def can_open(user, file):
	"""Whether a private file download (Frappe's /private/files route) serves the file to the user."""
	frappe.set_user(user)
	try:
		return bool(find_file_by_url(file.file_url))
	finally:
		frappe.set_user("crm.admin@example.com")


def enable_hierarchy():
	root = make_hierarchy_node(MANAGER, is_group=1)
	make_hierarchy_node(REP, reports_to=root.name)
	make_hierarchy_node(PEER, reports_to=root.name)
	rebuild_tree("CRM Sales Hierarchy")
	frappe.db.set_single_value("FCRM Settings", "enable_sales_hierarchy", 1)
