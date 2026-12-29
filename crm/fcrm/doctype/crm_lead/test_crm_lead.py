# Copyright (c) 2023, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

from unittest.mock import patch

import frappe
from frappe.cache_manager import clear_doctype_map
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields
from frappe.desk.doctype.tag.tag import add_tag
from frappe.desk.form.assign_to import add as assign_add
from frappe.desk.form.assign_to import remove as assign_remove
from frappe.tests import IntegrationTestCase

from crm.fcrm.doctype.crm_deal.test_crm_deal import create_assignment_rule
from crm.fcrm.doctype.crm_lead.crm_lead import convert_to_deal


class TestCRMLead(IntegrationTestCase):
	@classmethod
	def setUpClass(cls):
		"""Set up test records once for all tests"""
		if not frappe.db.exists("Salutation", "Mr"):
			frappe.get_doc({"doctype": "Salutation", "salutation": "Mr"}).insert(ignore_permissions=True)
			frappe.db.commit()  # nosemgrep

		super().setUpClass()

	@classmethod
	def tearDownClass(cls):
		"""Clean up test records after all tests"""
		frappe.db.rollback()
		super().tearDownClass()

	def tearDown(self):
		frappe.db.rollback()

	def test_lead_creation_with_first_name(self):
		"""Test creating a lead with first name"""
		lead = create_lead(
			first_name="John",
			last_name="Doe",
			email="john.doe@example.com",
			mobile_no="+1234567890",
		)

		self.assertTrue(lead.name)
		self.assertEqual(lead.first_name, "John")
		self.assertEqual(lead.last_name, "Doe")
		self.assertEqual(lead.email, "john.doe@example.com")
		self.assertEqual(lead.lead_name, "John Doe")

	def test_new_lead_starts_in_first_open_status(self):
		frappe.db.set_value("CRM Lead Status", {"type": "Open"}, "position", 10)
		frappe.get_doc(doctype="CRM Lead Status", lead_status="Inbox", type="Open", position=1).insert()
		# a tie on position goes to the older status
		frappe.get_doc(doctype="CRM Lead Status", lead_status="Walk-in", type="Open", position=1).insert()

		self.assertEqual(create_lead(first_name="Ada").status, "Inbox")
		self.assertEqual(create_lead(first_name="Bea", status="New").status, "New")

	def test_new_lead_falls_back_to_new_without_open_status(self):
		frappe.db.set_value("CRM Lead Status", {"type": "Open"}, "type", "Ongoing")

		self.assertEqual(create_lead(first_name="Ada").status, "New")

	def test_lead_name_with_salutation(self):
		"""Test lead name generation with salutation"""
		lead = create_lead(
			salutation="Mr",
			first_name="James",
			middle_name="Robert",
			last_name="Smith",
			email="james.smith@example.com",
		)

		self.assertEqual(lead.lead_name, "Mr James Robert Smith")
		self.assertEqual(lead.first_name, "James")
		self.assertEqual(lead.middle_name, "Robert")
		self.assertEqual(lead.last_name, "Smith")

	def test_invalid_email_validation(self):
		"""Test that invalid email raises validation error"""
		with self.assertRaises(frappe.exceptions.ValidationError):
			create_lead(
				first_name="Invalid",
				email="not-an-email",
			)

	def test_set_lead_name_scenarios(self):
		"""Test various scenarios for setting lead_name"""
		# Test 1: lead_name from organization when no first_name
		lead1 = frappe.get_doc({"doctype": "CRM Lead", "organization": "Tech Corp"})
		lead1.flags.ignore_mandatory = True
		lead1.insert()
		self.assertEqual(lead1.lead_name, "Tech Corp")
		self.assertEqual(lead1.title, "Tech Corp")

		# Test 2: lead_name from email prefix when no first_name or organization
		lead2 = frappe.get_doc({"doctype": "CRM Lead", "email": "contact@company.com"})
		lead2.flags.ignore_mandatory = True
		lead2.insert()
		self.assertEqual(lead2.lead_name, "contact")
		self.assertEqual(lead2.title, "contact")

		# Test 3: Throws error without first_name, organization, or email
		with self.assertRaises(frappe.exceptions.ValidationError) as context:
			create_lead()
		self.assertIn(
			"A Lead requires either a person's name or an organization's name", str(context.exception)
		)

		# Test 4: lead_name set to 'Unnamed Lead' with ignore_mandatory flag
		lead3 = frappe.get_doc({"doctype": "CRM Lead"})
		lead3.flags.ignore_mandatory = True
		lead3.insert()
		self.assertEqual(lead3.lead_name, "Unnamed Lead")
		self.assertEqual(lead3.title, "Unnamed Lead")

	def test_lead_title_generation(self):
		"""Test that title is set correctly"""
		lead = create_lead(
			first_name="Alice",
			organization="Acme Corp",
			email="alice@acme.com",
		)

		# Title should be organization if provided, otherwise lead_name
		self.assertEqual(lead.title, "Acme Corp")

		lead2 = create_lead(
			first_name="Bob",
			email="bob@example.com",
		)

		self.assertEqual(lead2.title, "Bob")

	def test_lead_owner_cannot_be_same_as_email(self):
		"""Test that lead owner cannot be same as lead email address"""

		with self.assertRaises(frappe.exceptions.ValidationError) as context:
			create_lead(
				first_name="Test",
				email="crm.user1@example.com",
				lead_owner="crm.user1@example.com",
			)
		self.assertIn("Lead Owner cannot be same as the Lead Email Address", str(context.exception))

	def test_update_lead_owner(self):
		"""Test that updating lead owner assigns and shares with the new owner"""
		# Create a lead without owner
		lead = create_lead(
			first_name="Owner",
			last_name="Test",
			email="ownertest@example.com",
		)

		self.assertFalse(lead.lead_owner)

		# Update lead owner
		lead.lead_owner = "Administrator"
		lead.save()

		# Verify owner was updated
		lead.reload()
		self.assertEqual(lead.lead_owner, "Administrator")

		# Verify agent was assigned
		assignees = lead.get_assigned_users()
		self.assertIn("Administrator", assignees)
		initial_assignees_count = len(assignees)

		# Verify document was shared with agent
		docshare = frappe.db.exists(
			"DocShare",
			{"user": "Administrator", "share_name": lead.name, "share_doctype": "CRM Lead"},
		)
		self.assertTrue(docshare)

		# Try to assign the same agent again - should not duplicate
		lead.assign_agent("Administrator")
		assignees_after = lead.get_assigned_users()
		self.assertEqual(len(assignees_after), initial_assignees_count)
		self.assertIn("Administrator", assignees_after)

		# Share with same agent again - should not duplicate docshare
		initial_docshares = frappe.get_all(
			"DocShare",
			filters={"share_name": lead.name, "share_doctype": "CRM Lead"},
		)
		initial_docshare_count = len(initial_docshares)
		lead.share_with_agent("Administrator")
		after_docshares = frappe.get_all(
			"DocShare",
			filters={"share_name": lead.name, "share_doctype": "CRM Lead"},
		)
		self.assertEqual(len(after_docshares), initial_docshare_count)

		lead.lead_owner = "crm.user1@example.com"
		lead.save()
		lead.reload()

		# Verify new owner is assigned and shared
		self.assertEqual(lead.lead_owner, "crm.user1@example.com")
		new_docshare = frappe.db.exists(
			"DocShare",
			{"user": "crm.user1@example.com", "share_name": lead.name, "share_doctype": "CRM Lead"},
		)
		self.assertTrue(new_docshare)

		# Verify old owner's share was removed
		old_docshare = frappe.db.exists(
			"DocShare",
			{"user": "Administrator", "share_name": lead.name, "share_doctype": "CRM Lead"},
		)
		self.assertFalse(old_docshare)

	def test_lead_creation_with_owner(self):
		"""Test creating a lead with lead owner assigns agent on insert"""
		lead = create_lead(
			first_name="Owned",
			last_name="Lead",
			email="ownedlead@example.com",
			lead_owner="Administrator",
		)

		# Verify lead was created with owner
		self.assertEqual(lead.lead_owner, "Administrator")

		# Verify agent was assigned during after_insert
		assignees = lead.get_assigned_users()
		self.assertIn("Administrator", assignees)

	def test_create_contact_from_lead(self):
		"""Test creating a contact from lead data"""
		lead = create_lead(
			first_name="Michael",
			last_name="Jordan",
			email="mj@bulls.com",
			mobile_no="+1234567890",
			phone="+0987654321",
			organization="Chicago Bulls",
			job_title="Player",
			salutation="Mr",
		)

		contact_name = lead.create_contact()
		self.assertTrue(contact_name)

		contact = frappe.get_doc("Contact", contact_name)
		self.assertEqual(contact.first_name, "Michael")
		self.assertEqual(contact.last_name, "Jordan")
		self.assertEqual(contact.email_id, "mj@bulls.com")
		self.assertEqual(contact.mobile_no, "+1234567890")
		self.assertEqual(contact.company_name, "Chicago Bulls")
		self.assertEqual(contact.designation, "Player")

	def test_create_organization_from_lead(self):
		"""Test creating an organization from lead data"""
		lead = create_lead(
			first_name="Steve",
			last_name="Jobs",
			email="steve@apple.com",
			organization="Apple Inc",
			website="https://apple.com",
			annual_revenue=1000000,
		)

		org_name = lead.create_organization()
		self.assertTrue(org_name)

		org = frappe.get_doc("CRM Organization", org_name)
		self.assertEqual(org.organization_name, "Apple Inc")
		self.assertEqual(org.website, "https://apple.com")
		self.assertEqual(org.annual_revenue, 1000000)

	def test_create_organization_with_existing_org(self):
		"""Test that existing organization is reused instead of creating duplicate"""
		# Create first lead with organization
		lead1 = create_lead(
			first_name="Person",
			last_name="One",
			email="person1@example.com",
			organization="Existing Corp",
		)
		org_name1 = lead1.create_organization()

		# Create second lead with same organization
		lead2 = create_lead(
			first_name="Person",
			last_name="Two",
			email="person2@example.com",
			organization="Existing Corp",
		)
		org_name2 = lead2.create_organization()

		# Should return the same organization
		self.assertEqual(org_name1, org_name2)

	def test_contact_exists_with_email(self):
		"""Test checking if contact already exists with same email"""
		lead1 = create_lead(
			first_name="John",
			last_name="Existing",
			email="existing@example.com",
			mobile_no="+1111111111",
		)
		lead1.create_contact()

		lead2 = create_lead(
			first_name="Jane",
			last_name="Duplicate",
			email="existing@example.com",
			mobile_no="+2222222222",
		)

		# Should throw error as contact with same email exists
		with self.assertRaises(frappe.exceptions.ValidationError) as context:
			lead2.create_contact()
		self.assertIn("Contact already exists", str(context.exception))

	def test_contact_not_reused_when_only_phone_matches(self):
		"""A different person sharing only a phone must not be reused as the contact"""
		lead1 = create_lead(
			first_name="Jane",
			last_name="Doe",
			email="frappe@example.com",
			mobile_no="+910000000099",
		)
		existing_contact = lead1.create_contact()

		# Different person, no email, but the same mobile number
		lead2 = create_lead(
			first_name="John",
			last_name="Doe",
			mobile_no="+910000000099",
		)
		contact_name = lead2.create_contact()

		self.assertNotEqual(contact_name, existing_contact)
		contact = frappe.get_doc("Contact", contact_name)
		self.assertEqual(contact.first_name, "John")
		self.assertEqual(contact.last_name, "Doe")

	def test_convert_lead_to_deal(self):
		"""Test converting a lead to a deal with new contact and organization"""
		lead = create_lead(
			first_name="Deal",
			last_name="Maker",
			email="dealmaker@example.com",
			mobile_no="+1234567890",
			organization="Deal Corp",
			annual_revenue=500000,
		)

		# Convert lead to deal
		deal_name = lead.convert_to_deal()
		self.assertTrue(deal_name)

		# Verify lead is marked as converted
		lead.reload()
		self.assertEqual(lead.converted, 1)

		# Verify deal was created
		deal = frappe.get_doc("CRM Deal", deal_name)
		self.assertEqual(deal.first_name, "Deal")
		self.assertEqual(deal.last_name, "Maker")
		self.assertEqual(deal.lead, lead.name)
		self.assertTrue(deal.organization)

		# Verify contact was created
		self.assertTrue(len(deal.contacts) > 0)
		contact_name = deal.contacts[0].contact
		contact = frappe.get_doc("Contact", contact_name)
		self.assertEqual(contact.first_name, "Deal")
		self.assertEqual(contact.last_name, "Maker")
		self.assertEqual(contact.email_id, "dealmaker@example.com")

		# Verify organization was created
		org = frappe.get_doc("CRM Organization", deal.organization)
		self.assertEqual(org.organization_name, "Deal Corp")
		self.assertEqual(org.annual_revenue, 500000)

	def test_convert_lead_with_existing_contact_and_org(self):
		"""Test converting lead with existing contact and organization"""
		# Create existing contact
		existing_contact = frappe.get_doc(
			{
				"doctype": "Contact",
				"first_name": "Existing",
				"last_name": "Contact",
				"email_ids": [{"email_id": "existing@contact.com", "is_primary": 1}],
			}
		).insert()

		# Create existing organization
		existing_org = frappe.get_doc(
			{
				"doctype": "CRM Organization",
				"organization_name": "Existing Org Inc",
				"annual_revenue": 2000000,
			}
		).insert()

		# Create lead
		lead = create_lead(
			first_name="Existing",
			last_name="Contact",
			email="existing@contact.com",
			organization="Existing Org Inc",
		)

		# Convert lead using existing contact and org
		deal_name = lead.convert_to_deal()

		# Verify deal was created with existing records
		deal = frappe.get_doc("CRM Deal", deal_name)
		self.assertTrue(deal.name)

		# Verify existing contact is linked
		self.assertTrue(len(deal.contacts) > 0)
		self.assertEqual(deal.contacts[0].contact, existing_contact.name)

		# Verify existing organization is linked
		self.assertEqual(deal.organization, existing_org.name)

	def test_convert_to_deal_api(self):
		"""Test convert_to_deal API function"""
		lead = create_lead(
			first_name="API",
			last_name="Test",
			email="apitest@example.com",
			mobile_no="+5555555555",
			organization="API Test Corp",
			annual_revenue=300000,
		)

		# Convert lead to deal using API
		deal_name = convert_to_deal(lead=lead.name)
		self.assertTrue(deal_name)

		# Verify lead is marked as converted
		lead.reload()
		self.assertEqual(lead.converted, 1)

		# Verify deal was created
		deal = frappe.get_doc("CRM Deal", deal_name)
		self.assertEqual(deal.first_name, "API")
		self.assertEqual(deal.last_name, "Test")
		self.assertEqual(deal.lead, lead.name)
		self.assertTrue(deal.organization)

		# Verify contact was created
		self.assertTrue(len(deal.contacts) > 0)
		contact_name = deal.contacts[0].contact
		contact = frappe.get_doc("Contact", contact_name)
		self.assertEqual(contact.first_name, "API")
		self.assertEqual(contact.email_id, "apitest@example.com")

		# Verify organization was created
		org = frappe.get_doc("CRM Organization", deal.organization)
		self.assertEqual(org.organization_name, "API Test Corp")
		self.assertEqual(org.annual_revenue, 300000)

	def test_convert_links_reused_contact_to_organization(self):
		"""A contact without a company joins the deal's organization"""
		contact = create_contact("reused@example.com")
		organization = create_organization("Thermal Lab / Data Center")
		lead = create_lead(first_name="Reused", email="reused@example.com", organization=organization)

		deal = convert_to_deal(lead=lead.name, existing_organization=organization)

		self.assertEqual(frappe.get_list("Contact", {"company_name": organization}, pluck="name"), [contact])
		self.assertEqual(frappe.get_list("CRM Deal", {"organization": organization}, pluck="name"), [deal])

	def test_convert_keeps_company_of_reused_contact(self):
		"""A contact that already has a company is not moved to the deal's organization"""
		contact = create_contact("employed@example.com", company_name="Current Employer")
		organization = create_organization("Another Org")
		lead = create_lead(first_name="Employed", email="employed@example.com", organization=organization)

		convert_to_deal(lead=lead.name, existing_contact=contact, existing_organization=organization)

		self.assertEqual(frappe.db.get_value("Contact", contact, "company_name"), "Current Employer")

	def test_convert_links_new_contact_to_chosen_organization(self):
		"""A new contact gets the organization chosen on conversion, not the lead's old one"""
		organization = create_organization("Chosen Org")
		lead = create_lead(first_name="Fresh", email="fresh@example.com", organization="Typed Org")

		deal = convert_to_deal(lead=lead.name, existing_organization=organization)

		contact = frappe.get_doc("CRM Deal", deal).contacts[0].contact
		self.assertEqual(frappe.db.get_value("Contact", contact, "company_name"), organization)

	def test_cannot_convert_lost_lead_to_deal(self):
		"""Lost leads cannot be converted to deals."""
		if not frappe.db.exists("CRM Lost Reason", "Not interested"):
			frappe.get_doc({"doctype": "CRM Lost Reason", "lost_reason": "Not interested"}).insert()

		for status in ("Junk", "Unqualified"):
			with self.subTest(status=status):
				lead = create_lead(first_name=status, status=status, lost_reason="Not interested")
				with self.assertRaisesRegex(
					frappe.ValidationError, f"Cannot convert a lead with status {status}"
				):
					convert_to_deal(lead=lead.name)
				lead.reload()
				self.assertFalse(lead.converted)

	def test_cannot_convert_lead_twice(self):
		"""A converted lead refuses another conversion unless asked to create one."""
		lead = create_lead(first_name="Twice")
		deal = convert_to_deal(lead=lead.name)

		with self.assertRaisesRegex(frappe.ValidationError, "already converted"):
			convert_to_deal(lead=lead.name)
		self.assertEqual(convert_to_deal(lead=lead.name, if_converted="Return Existing"), deal)
		self.assertEqual(frappe.db.count("CRM Deal", {"lead": lead.name}), 1)

	def test_convert_to_deal_api_with_existing_records(self):
		"""Test convert_to_deal API with existing contact and organization parameters"""
		# Create existing contact
		existing_contact = frappe.get_doc(
			{
				"doctype": "Contact",
				"first_name": "API",
				"last_name": "Contact",
				"email_ids": [{"email_id": "apicontact@example.com", "is_primary": 1}],
			}
		).insert()

		# Create existing organization
		existing_org = frappe.get_doc(
			{
				"doctype": "CRM Organization",
				"organization_name": "API Org Ltd",
				"annual_revenue": 1500000,
			}
		).insert()

		# Create lead
		lead = create_lead(
			first_name="API",
			last_name="Lead",
			email="apilead@example.com",
			organization="Should Be Replaced",
		)

		# Convert lead using API with existing records
		deal_name = convert_to_deal(
			lead=lead.name,
			existing_contact=existing_contact.name,
			existing_organization=existing_org.name,
		)

		# Verify deal was created with existing records
		deal = frappe.get_doc("CRM Deal", deal_name)
		self.assertTrue(deal.name)

		# Verify existing contact is linked
		self.assertTrue(len(deal.contacts) > 0)
		self.assertEqual(deal.contacts[0].contact, existing_contact.name)

		# Verify existing organization is linked
		self.assertEqual(deal.organization, existing_org.name)

	def test_lead_fields_copied_to_deal(self):
		"""Test that relevant lead fields are copied to deal during conversion"""
		lead = create_lead(
			first_name="Copy",
			last_name="Test",
			email="copytest@example.com",
			mobile_no="+9999999999",
			organization="Copy Test Inc",
			website="https://copytest.com",
			annual_revenue=750000,
			job_title="CEO",
		)

		deal_name = lead.convert_to_deal()
		deal = frappe.get_doc("CRM Deal", deal_name)

		# Verify fields are copied
		self.assertEqual(deal.first_name, "Copy")
		self.assertEqual(deal.last_name, "Test")
		self.assertEqual(deal.website, "https://copytest.com")
		self.assertEqual(deal.annual_revenue, 750000)
		self.assertEqual(deal.job_title, "CEO")

	def test_no_of_employees_propagated_to_organization_on_conversion(self):
		"""Test that no_of_employees on lead is copied to the organization created on conversion"""
		lead = create_lead(
			first_name="Employees",
			last_name="Test",
			email="employeestest@example.com",
			organization="Employees Test Inc",
			no_of_employees="201-500",
		)

		deal_name = lead.convert_to_deal()
		deal = frappe.get_doc("CRM Deal", deal_name)

		org = frappe.get_doc("CRM Organization", deal.organization)
		self.assertEqual(org.no_of_employees, "201-500")

	def test_custom_fields_copied_to_deal_by_label(self):
		"""Custom Lead fields map to matching custom Deal fields."""
		create_lead_deal_custom_fields()
		lead = create_lead(
			first_name="Custom",
			organization="Custom Field Inc",
			custom_lead_conversion_region="North",
		)

		deal_name = lead.convert_to_deal()
		deal = frappe.get_doc("CRM Deal", deal_name)

		self.assertEqual(deal.custom_deal_conversion_region, "North")

	def test_assignees_transferred_on_conversion(self):
		"""Test that additional assignees are transferred from lead to deal on conversion"""
		lead = create_lead(
			first_name="Transfer",
			lead_owner="Administrator",
		)

		lead.assign_agent("crm.user1@example.com")

		lead_assignees = lead.get_assigned_users()

		self.assertIn("Administrator", lead_assignees)
		self.assertIn("crm.user1@example.com", lead_assignees)

		deal_name = lead.convert_to_deal()
		deal = frappe.get_doc("CRM Deal", deal_name)

		deal_assignees = deal.get_assigned_users()
		self.assertIn("Administrator", deal_assignees)
		self.assertIn("crm.user1@example.com", deal_assignees)

	def test_tags_copied_to_deal_on_conversion(self):
		lead = create_lead(first_name="Tagged")
		add_tag("priority", "CRM Lead", lead.name)
		add_tag("trade-show", "CRM Lead", lead.name)

		deal_name = lead.convert_to_deal()

		self.assertEqual(frappe.db.get_value("CRM Deal", deal_name, "_user_tags"), "priority,trade-show")
		tagged = frappe.get_all(
			"Tag Link", filters={"document_type": "CRM Deal", "document_name": deal_name}, pluck="tag"
		)
		self.assertEqual(set(tagged), {"priority", "trade-show"})

	def test_deal_owner_kept_on_conversion_with_co_assignees(self):
		"""Transferring co-assignees must not take ownership of the converted deal."""
		lead = create_lead(first_name="KeepOwner", lead_owner="crm.user1@example.com")
		assign_add({"assign_to": ["crm.user2@example.com"], "doctype": "CRM Lead", "name": lead.name})

		deal_name = lead.convert_to_deal()

		self.assertEqual(frappe.db.get_value("CRM Deal", deal_name, "deal_owner"), "crm.user1@example.com")
		deal = frappe.get_doc("CRM Deal", deal_name)
		self.assertEqual(set(deal.get_assigned_users()), {"crm.user1@example.com", "crm.user2@example.com"})

	def test_owner_cleared_on_unassign(self):
		"""Unassigning the current owner clears lead_owner"""
		lead = create_lead(first_name="Owner", lead_owner="crm.user1@example.com")
		self.assertEqual(lead.lead_owner, "crm.user1@example.com")

		assign_remove("CRM Lead", lead.name, "crm.user1@example.com")

		self.assertIsNone(frappe.db.get_value("CRM Lead", lead.name, "lead_owner"))

	def test_co_assignee_keeps_owner(self):
		"""Adding another assignee does not take ownership from the current owner"""
		lead = create_lead(first_name="Coassign", lead_owner="crm.user1@example.com")
		assign_add({"assign_to": ["crm.user2@example.com"], "doctype": "CRM Lead", "name": lead.name})
		self.assertEqual(frappe.db.get_value("CRM Lead", lead.name, "lead_owner"), "crm.user1@example.com")

	def test_assignment_rule_takes_ownership(self):
		"""An Assignment Rule routes the lead, so its assignee replaces an owner who has no assignment"""
		lead = create_lead(first_name="Ruled")
		frappe.db.set_value("CRM Lead", lead.name, "lead_owner", "crm.user1@example.com")
		create_assignment_rule("CRM Lead", "crm.user2@example.com")
		# The rollback removes the rule, but not its entry in the cached rule map.
		self.addCleanup(clear_doctype_map, "Assignment Rule", "CRM Lead")

		lead.reload()
		lead.save()

		self.assertEqual(lead.get_assigned_users(), {"crm.user2@example.com"})
		self.assertEqual(frappe.db.get_value("CRM Lead", lead.name, "lead_owner"), "crm.user2@example.com")

	def test_removing_co_assignee_keeps_owner(self):
		"""Unassigning a user who is not the owner leaves the owner in place"""
		lead = create_lead(first_name="Coremove", lead_owner="crm.user1@example.com")
		assign_add({"assign_to": ["crm.user2@example.com"], "doctype": "CRM Lead", "name": lead.name})

		assign_remove("CRM Lead", lead.name, "crm.user2@example.com")

		self.assertEqual(frappe.db.get_value("CRM Lead", lead.name, "lead_owner"), "crm.user1@example.com")

	def test_negative_currency_fields_rejected(self):
		"""Test that Currency fields reject negative values"""
		with self.assertRaises(frappe.NonNegativeError):
			create_lead(first_name="Negative", email="negative.revenue@example.com", annual_revenue=-100)
		with self.assertRaises(frappe.NonNegativeError):
			create_lead(first_name="Negative", products=[{"product_name": "Refund", "qty": 1, "rate": -100}])

	def test_unique_email_rejects_duplicates(self):
		"""A Unique field set via Customize Form is enforced even when the DB index stays non-unique"""
		email_field = frappe.get_meta("CRM Lead").get_field("email")
		with patch.object(email_field, "unique", 1):
			lead = create_lead(first_name="Unique", email="unique.lead@example.com")
			with self.assertRaises(frappe.UniqueValidationError):
				create_lead(first_name="Duplicate", email="unique.lead@example.com")
			lead.save()

	def test_status_change_log_records_lead_status_types(self):
		"""Status change log rows store the CRM Lead Status type of each status"""
		lead = create_lead(first_name="Status Log", status="New")
		lead.status = "Contacted"
		lead.save()
		lead.reload()

		new_type = frappe.db.get_value("CRM Lead Status", "New", "type")
		contacted_type = frappe.db.get_value("CRM Lead Status", "Contacted", "type")
		log = lead.status_change_log
		self.assertEqual(len(log), 2)
		self.assertEqual(log[0].get("from"), "New")
		self.assertEqual(log[0].from_type, new_type)
		self.assertEqual(log[0].to, "Contacted")
		self.assertEqual(log[0].to_type, contacted_type)
		self.assertEqual(log[1].get("from"), "Contacted")
		self.assertEqual(log[1].from_type, contacted_type)

	def test_status_change_log_ignores_deal_status_with_same_name(self):
		"""A CRM Deal Status with the same name as a lead status must not set the type in the lead's log"""
		frappe.get_doc(
			{"doctype": "CRM Deal Status", "deal_status": "_Test Shared Status", "type": "Won"}
		).insert()
		frappe.get_doc(
			{"doctype": "CRM Lead Status", "lead_status": "_Test Shared Status", "type": "Ongoing"}
		).insert()
		frappe.get_doc(
			{"doctype": "CRM Lead Status", "lead_status": "_Test Lead Only Status", "type": "On Hold"}
		).insert()

		lead = create_lead(first_name="Shared Status", status="_Test Shared Status")
		lead.status = "_Test Lead Only Status"
		lead.save()
		lead.reload()

		log = lead.status_change_log
		self.assertEqual(log[0].from_type, "Ongoing")
		self.assertEqual(log[0].to_type, "On Hold")
		self.assertEqual(log[1].from_type, "On Hold")

	def test_product_totals_from_rows(self):
		lead = create_lead(
			first_name="Products",
			products=[
				{"product_name": "Widget", "qty": 2, "rate": 100},
				{"product_name": "Gadget", "qty": 1, "rate": 50, "discount_percentage": 10},
			],
		)

		self.assertEqual((lead.total, lead.net_total), (250, 245))
		stored = frappe.db.get_value("CRM Lead", lead.name, ["total", "net_total"], as_dict=True)
		self.assertEqual((stored.total, stored.net_total), (250, 245))

	def test_products_and_totals_copied_to_deal(self):
		lead = create_lead(
			first_name="Products",
			email="products@example.com",
			products=[{"product_name": "Widget", "qty": 2, "rate": 100, "discount_percentage": 10}],
		)

		deal = frappe.get_doc("CRM Deal", lead.convert_to_deal())

		self.assertEqual(
			[(row.product_name, row.amount, row.net_amount) for row in deal.products], [("Widget", 200, 180)]
		)
		self.assertEqual((deal.total, deal.net_total), (200, 180))
		self.assertEqual(len(frappe.get_doc("CRM Lead", lead.name).products), 1)

	def test_lead_owner_cannot_be_same_as_email_with_a_generated_user_id(self):
		from frappe.core.doctype.user.test_user import test_user

		with (
			test_user(roles=["Sales User"], generated_id=True) as owner,
			self.assertRaises(frappe.ValidationError) as context,
		):
			create_lead(first_name="Test", email=owner.email, lead_owner=owner.name)

		self.assertIn("Lead Owner cannot be same as the Lead Email Address", str(context.exception))


def create_contact(email, **kwargs):
	contact = frappe.new_doc("Contact", first_name="Test", **kwargs)
	contact.append("email_ids", {"email_id": email, "is_primary": 1})
	return contact.insert().name


def create_organization(name):
	return frappe.new_doc("CRM Organization", organization_name=name).insert().name


def create_lead(**kwargs):
	"""Helper function to create a CRM Lead for testing"""
	data = {"doctype": "CRM Lead"}
	data.update(kwargs)
	return frappe.get_doc(data).insert()


def create_lead_deal_custom_fields():
	create_custom_fields(
		{
			"CRM Lead": [conversion_region_field("custom_lead_conversion_region")],
			"CRM Deal": [conversion_region_field("custom_deal_conversion_region")],
		},
		ignore_validate=True,
	)
	frappe.clear_cache(doctype="CRM Lead")
	frappe.clear_cache(doctype="CRM Deal")


def conversion_region_field(fieldname):
	return {
		"fieldname": fieldname,
		"fieldtype": "Data",
		"insert_after": "source",
		"label": "Conversion Region",
	}
