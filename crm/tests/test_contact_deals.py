import frappe
from frappe.tests import IntegrationTestCase

from crm.api.contact import get_linked_deals
from crm.api.list_view import get_list_view
from crm.permissions.test_org_hierarchy import make_user


class TestContactLinkedDeals(IntegrationTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		make_user("rep1-45892@example.com", roles=["Sales User"])
		make_user("rep2-45892@example.com", roles=["Sales User"])

	def setUp(self):
		frappe.db.savepoint("test_contact_deals")
		self.contact = frappe.get_doc({"doctype": "Contact", "first_name": "Contact Deals"}).insert(
			ignore_permissions=True
		)

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback(save_point="test_contact_deals")

	def test_lists_the_deals_that_name_the_contact(self):
		own = make_deal("rep1-45892@example.com", self.contact.name)
		other = make_deal("rep2-45892@example.com", self.contact.name)
		make_deal("rep1-45892@example.com", None)

		deals = get_linked_deals(self.contact.name)

		self.assertEqual({deal.name for deal in deals}, {own.name, other.name})
		self.assertEqual(next(deal for deal in deals if deal.name == own.name).deal_owner_name, "rep1-45892")

	def test_leaves_out_the_deals_the_user_cannot_read(self):
		own = make_deal("rep1-45892@example.com", self.contact.name)
		make_deal("rep2-45892@example.com", self.contact.name)

		frappe.set_user("rep1-45892@example.com")
		deals = get_linked_deals(self.contact.name)

		self.assertEqual([deal.name for deal in deals], [own.name])


class TestDealsThroughContactsTable(IntegrationTestCase):
	"""get_list_view's child_filter lists the deals whose CRM Contacts table names a contact."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		make_user("rep1-45892@example.com", roles=["Sales User"])
		make_user("rep2-45892@example.com", roles=["Sales User"])

	def setUp(self):
		frappe.db.savepoint("test_contact_deals_list")
		self.contact = frappe.get_doc({"doctype": "Contact", "first_name": "Contact Deals List"}).insert(
			ignore_permissions=True
		)

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback(save_point="test_contact_deals_list")

	def list_deals(self, **kwargs):
		child_filter = {"doctype": "CRM Contacts", "fieldname": "contact", "value": self.contact.name}
		return get_list_view("CRM Deal", filters={}, child_filter=child_filter, **kwargs)

	def test_lists_each_deal_once_with_its_count(self):
		twice = make_deal("rep1-45892@example.com", self.contact.name)
		twice.append("contacts", {"contact": self.contact.name})
		twice.save(ignore_permissions=True)
		once = make_deal("rep2-45892@example.com", self.contact.name)
		make_deal("rep1-45892@example.com", None)

		view = self.list_deals()

		self.assertEqual(
			sorted(record["name"] for record in view["records"]), sorted([twice.name, once.name])
		)
		self.assertEqual(view["total"], 2)
		# the response's view keeps the filters as sent
		self.assertEqual(view["view"]["filters"], {})

	def test_leaves_out_the_deals_the_user_cannot_read(self):
		own = make_deal("rep1-45892@example.com", self.contact.name)
		make_deal("rep2-45892@example.com", self.contact.name)

		frappe.set_user("rep1-45892@example.com")
		view = self.list_deals()

		self.assertEqual([record["name"] for record in view["records"]], [own.name])
		self.assertEqual(view["total"], 1)

	def test_a_contact_on_no_deal_lists_none(self):
		view = self.list_deals()
		self.assertEqual((view["records"], view["total"]), ([], 0))

	def test_needs_a_child_table_of_the_doctype_and_one_of_its_fields(self):
		with self.assertRaises(frappe.ValidationError):
			get_list_view("CRM Deal", child_filter={"doctype": "Contact Email", "fieldname": "email_id"})
		with self.assertRaises(frappe.ValidationError):
			get_list_view("CRM Deal", child_filter={"doctype": "CRM Contacts", "fieldname": "missing"})
		with self.assertRaises(frappe.ValidationError):
			get_list_view(
				"CRM Deal",
				filters={"name": "CRM-DEAL-1"},
				child_filter={"doctype": "CRM Contacts", "fieldname": "contact", "value": "x"},
			)


def make_deal(owner_email, contact):
	doc = frappe.get_doc({"doctype": "CRM Deal", "deal_owner": owner_email, "organization": "Test Org"})
	if contact:
		doc.append("contacts", {"contact": contact})
	doc.flags.ignore_mandatory = True
	doc.flags.ignore_links = True
	return doc.insert(ignore_permissions=True)
