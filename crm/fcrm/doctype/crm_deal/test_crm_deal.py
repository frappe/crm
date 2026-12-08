# Copyright (c) 2023, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

import frappe
from frappe.cache_manager import clear_doctype_map
from frappe.desk.form.assign_to import add as assign_add
from frappe.desk.form.assign_to import remove as assign_remove
from frappe.permissions import add_permission, update_permission_property
from frappe.tests import IntegrationTestCase

from crm.api.record import (
	delete_records,
	get_assignees,
	get_linked_records,
	remove_assignees,
	update_record,
)
from crm.fcrm.doctype.crm_deal.api import get_deal_contacts
from crm.fcrm.doctype.crm_deal.crm_deal import (
	add_contact,
	create_deal,
	remove_contact,
	set_primary_contact,
)
from crm.permissions.test_org_hierarchy import make_user


class TestCRMDeal(IntegrationTestCase):
	def tearDown(self) -> None:
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def test_deal_creation_with_organization(self):
		"""Test creating a deal with organization"""
		deal = create_test_deal(
			organization="Test Org Inc",
			annual_revenue=1000000,
			status="Qualification",
		)

		self.assertTrue(deal.name)
		self.assertTrue(deal.organization)
		self.assertEqual(deal.annual_revenue, 1000000)

	def test_set_primary_contact(self):
		"""Test setting primary contact from contacts table"""
		# Create contacts
		contact1 = create_test_contact(first_name="John", last_name="Doe", email="john@example.com")
		contact2 = create_test_contact(
			first_name="Jane", last_name="Smith", email="jane@example.com", mobile_no="+1234567890"
		)

		# Create deal with two contacts
		deal = create_test_deal(organization="Contact Test Org")
		deal.append("contacts", {"contact": contact1.name})
		deal.append("contacts", {"contact": contact2.name, "is_primary": 1})
		deal.save()

		# Verify primary contact is set
		deal.reload()
		primary_contacts = [c for c in deal.contacts if c.is_primary == 1]
		self.assertEqual(len(primary_contacts), 1)
		self.assertEqual(primary_contacts[0].contact, contact2.name)

	def test_set_primary_email_mobile_no(self):
		"""Test that email and mobile are set from primary contact"""
		# Create contact
		contact = create_test_contact(
			first_name="Test",
			last_name="User",
			email="testuser@example.com",
			mobile_no="+9876543210",
			phone="+1111111111",
		)

		# Create deal with contact
		deal = create_test_deal(organization="Email Test Org")
		deal.append("contacts", {"contact": contact.name, "is_primary": 1})
		deal.save()

		# Verify email and mobile are set from contact
		deal.reload()
		self.assertEqual(deal.email, "testuser@example.com")
		self.assertEqual(deal.mobile_no, "+9876543210")
		self.assertEqual(deal.phone, "+1111111111")

	def test_multiple_primary_contacts_error(self):
		"""Test that having multiple primary contacts throws error"""
		contact1 = create_test_contact(first_name="Primary1", email="p1@example.com")
		contact2 = create_test_contact(first_name="Primary2", email="p2@example.com")

		deal = create_test_deal(organization="Multiple Primary Test")
		deal.append("contacts", {"contact": contact1.name, "is_primary": 1})
		deal.append("contacts", {"contact": contact2.name, "is_primary": 1})

		with self.assertRaises(frappe.exceptions.ValidationError) as context:
			deal.save()
		self.assertIn("Only one", str(context.exception))

	def test_no_primary_contact_clears_email(self):
		"""Test that email/mobile on deal (not child table) are cleared when no primary contact"""
		contact1 = create_test_contact(
			first_name="Primary", email="primary@example.com", mobile_no="+1111111111"
		)
		contact2 = create_test_contact(first_name="NonPrimary", email="nonprimary@example.com")

		# Create deal with primary contact - email should be set
		deal = create_test_deal(
			organization="No Primary Org",
			expected_deal_value=1000,
			expected_closure_date="2026-12-31",
		)
		deal.append("contacts", {"contact": contact1.name, "is_primary": 1})
		deal.save()
		deal.reload()

		self.assertEqual(deal.email, "primary@example.com")
		self.assertEqual(deal.mobile_no, "+1111111111")

		# Change to non-primary contact - deal email should be cleared
		for c in deal.contacts:
			c.is_primary = 0
		deal.append("contacts", {"contact": contact2.name, "is_primary": 0})
		deal.save()
		deal.reload()

		# Deal-level fields should be cleared since no primary contact
		self.assertEqual(deal.email, "")
		self.assertEqual(deal.mobile_no, "")
		self.assertEqual(deal.phone, "")

	def test_deal_owner_assignment(self):
		"""Test that deal owner is assigned on creation"""
		deal = create_test_deal(organization="Owner Test Org", deal_owner="Administrator")

		# Verify deal owner is assigned
		assignees = deal.get_assigned_users()
		self.assertIn("Administrator", assignees)

	def test_update_deal_owner(self):
		"""Test updating deal owner assigns and shares with new owner"""
		# Create deal without owner
		deal = create_test_deal(organization="Update Owner Org")
		self.assertFalse(deal.deal_owner)

		# Update deal owner
		deal.deal_owner = "Administrator"
		deal.save()

		# Verify assignment and share
		deal.reload()
		self.assertEqual(deal.deal_owner, "Administrator")
		assignees = deal.get_assigned_users()
		self.assertIn("Administrator", assignees)

		docshare = frappe.db.exists(
			"DocShare",
			{"user": "Administrator", "share_name": deal.name, "share_doctype": "CRM Deal"},
		)
		self.assertTrue(docshare)

		# Try to assign same agent again - should not duplicate
		initial_count = len(assignees)
		deal.assign_agent("Administrator")
		assignees_after = deal.get_assigned_users()
		self.assertEqual(len(assignees_after), initial_count)

	def test_owner_cleared_on_unassign(self):
		"""Unassigning the current owner clears deal_owner"""
		deal = create_test_deal(organization="Owner Clear Org", deal_owner="crm.user1@example.com")
		self.assertEqual(deal.deal_owner, "crm.user1@example.com")

		assign_remove("CRM Deal", deal.name, "crm.user1@example.com")

		self.assertIsNone(frappe.db.get_value("CRM Deal", deal.name, "deal_owner"))

	def test_reassignment_moves_owner(self):
		"""After the owner is unassigned, assigning a new user makes them the owner"""
		deal = create_test_deal(organization="Reassign Org", deal_owner="crm.user1@example.com")

		# Frappe assignment rules unassign before assign in one cycle; mirror that order
		assign_remove("CRM Deal", deal.name, "crm.user1@example.com")
		self.assertIsNone(frappe.db.get_value("CRM Deal", deal.name, "deal_owner"))

		assign_add({"assign_to": ["crm.user2@example.com"], "doctype": "CRM Deal", "name": deal.name})

		self.assertEqual(frappe.db.get_value("CRM Deal", deal.name, "deal_owner"), "crm.user2@example.com")

	def test_co_assignee_keeps_owner(self):
		"""Adding another assignee does not take ownership from the current owner"""
		deal = create_test_deal(organization="Co-assign Org", deal_owner="crm.user1@example.com")
		assign_add({"assign_to": ["crm.user2@example.com"], "doctype": "CRM Deal", "name": deal.name})
		self.assertEqual(frappe.db.get_value("CRM Deal", deal.name, "deal_owner"), "crm.user1@example.com")

	def test_assignment_takes_empty_owner(self):
		"""The first assignee of an ownerless deal becomes its owner"""
		deal = create_test_deal(organization="Ownerless Org")
		assign_add({"assign_to": ["crm.user2@example.com"], "doctype": "CRM Deal", "name": deal.name})
		self.assertEqual(frappe.db.get_value("CRM Deal", deal.name, "deal_owner"), "crm.user2@example.com")

	def test_assignment_rule_takes_ownership(self):
		"""An Assignment Rule routes the deal, so its assignee replaces an owner who has no assignment"""
		deal = create_test_deal(organization="Rule Org")
		frappe.db.set_value("CRM Deal", deal.name, "deal_owner", "crm.user1@example.com")
		create_assignment_rule("CRM Deal", "crm.user2@example.com")
		# The rollback removes the rule, but not its entry in the cached rule map.
		self.addCleanup(clear_doctype_map, "Assignment Rule", "CRM Deal")

		deal.reload()
		deal.save()

		self.assertEqual(deal.get_assigned_users(), {"crm.user2@example.com"})
		self.assertEqual(frappe.db.get_value("CRM Deal", deal.name, "deal_owner"), "crm.user2@example.com")

	def test_removing_co_assignee_keeps_owner(self):
		"""Unassigning a user who is not the owner leaves the owner in place"""
		deal = create_test_deal(organization="Co-remove Org", deal_owner="crm.user1@example.com")
		assign_add({"assign_to": ["crm.user2@example.com"], "doctype": "CRM Deal", "name": deal.name})

		assign_remove("CRM Deal", deal.name, "crm.user2@example.com")

		self.assertEqual(frappe.db.get_value("CRM Deal", deal.name, "deal_owner"), "crm.user1@example.com")

	def test_removing_owner_leaves_owner_empty(self):
		"""Unassigning the owner clears the owner even when other assignees remain"""
		deal = create_test_deal(organization="Owner Leaves Org", deal_owner="crm.user1@example.com")
		assign_add({"assign_to": ["crm.user2@example.com"], "doctype": "CRM Deal", "name": deal.name})

		assign_remove("CRM Deal", deal.name, "crm.user1@example.com")

		self.assertIsNone(frappe.db.get_value("CRM Deal", deal.name, "deal_owner"))

	def test_todo_assignment_requires_deal_access(self):
		"""A direct ToDo against a deal is rejected when the creator cannot access it"""
		deal = create_test_deal(organization="No Access Assign Org", deal_owner="crm.user1@example.com")

		frappe.set_user(create_test_user_without_deal_access())
		with self.assertRaises(frappe.PermissionError):
			frappe.get_doc(
				{
					"doctype": "ToDo",
					"description": "Take over",
					"reference_type": "CRM Deal",
					"reference_name": deal.name,
					"allocated_to": frappe.session.user,
				}
			).insert()

		self.assertEqual(frappe.db.get_value("CRM Deal", deal.name, "deal_owner"), "crm.user1@example.com")

	def test_owner_can_assign_via_direct_todo(self):
		"""A user who can access the deal may assign it with a direct ToDo, which keeps the owner"""
		deal = create_test_deal(organization="Direct Assign Org", deal_owner="crm.user1@example.com")

		frappe.set_user("crm.user1@example.com")
		frappe.get_doc(
			{
				"doctype": "ToDo",
				"description": "Hand over",
				"reference_type": "CRM Deal",
				"reference_name": deal.name,
				"allocated_to": "crm.user2@example.com",
			}
		).insert()

		self.assertIn("crm.user2@example.com", deal.get_assigned_users())
		self.assertEqual(frappe.db.get_value("CRM Deal", deal.name, "deal_owner"), "crm.user1@example.com")

	def test_todo_reference_change_requires_deal_access(self):
		"""Pointing an existing ToDo at a deal is rejected when the user cannot access it"""
		deal = create_test_deal(organization="Retarget Org", deal_owner="crm.user1@example.com")

		frappe.set_user(create_test_user_without_deal_access())
		todo = frappe.get_doc(
			{"doctype": "ToDo", "description": "Unlinked", "allocated_to": frappe.session.user}
		).insert()
		todo.reference_type = "CRM Deal"
		todo.reference_name = deal.name
		with self.assertRaises(frappe.PermissionError):
			todo.save()

	def test_todo_reassignment_requires_deal_access(self):
		"""Moving a deal's ToDo to another user is rejected when the editor cannot access the deal"""
		user = create_test_user_without_deal_access()
		todo_name = create_deal_todo(
			create_test_deal(organization="Reassign ToDo Org"),
			allocated_to="crm.user1@example.com",
			assigned_by=user,
		)

		frappe.set_user(user)
		todo = frappe.get_doc("ToDo", todo_name)
		todo.allocated_to = user
		with self.assertRaises(frappe.PermissionError):
			todo.save()

	def test_reopening_cancelled_todo_requires_deal_access(self):
		"""A user removed from a deal cannot reopen their cancelled ToDo to get access back"""
		user = make_user("todo-reopen@example.com", roles=["Sales User"]).name
		deal = create_test_deal(organization="Reopen Org", deal_owner="crm.user1@example.com")
		assign_add({"assign_to": [user], "doctype": "CRM Deal", "name": deal.name})
		assign_remove("CRM Deal", deal.name, user)
		todo_name = frappe.db.get_value("ToDo", {"reference_name": deal.name, "allocated_to": user})

		frappe.set_user(user)
		self.assertFalse(frappe.has_permission("CRM Deal", "read", deal.name))
		todo = frappe.get_doc("ToDo", todo_name)
		todo.status = "Open"
		with self.assertRaises(frappe.PermissionError):
			todo.save()

	def test_owner_can_reassign_todo(self):
		"""A user who can access the deal may move its ToDo to another user"""
		deal = create_test_deal(organization="Owner Reassign Org", deal_owner="crm.user1@example.com")
		todo_name = create_deal_todo(
			deal, allocated_to="crm.user1@example.com", assigned_by="crm.user1@example.com"
		)

		frappe.set_user("crm.user1@example.com")
		todo = frappe.get_doc("ToDo", todo_name)
		todo.allocated_to = "crm.user2@example.com"
		todo.save()

	def test_other_todo_edits_skip_deal_access(self):
		"""Editing a ToDo without changing its assignment needs no access to the deal"""
		user = create_test_user_without_deal_access()
		todo_name = create_deal_todo(create_test_deal(organization="Free Edit Org"), allocated_to=user)

		frappe.set_user(user)
		todo = frappe.get_doc("ToDo", todo_name)
		todo.description = "Edited"
		todo.status = "Closed"
		todo.save()

	def test_task_unassign_does_not_touch_owner(self):
		"""Cancelling a CRM Task assignment is a no-op for owner fields"""
		deal = create_test_deal(organization="Task Org")
		task = frappe.get_doc(
			{
				"doctype": "CRM Task",
				"title": "Owner sync task",
				"reference_doctype": "CRM Deal",
				"reference_docname": deal.name,
			}
		).insert()

		assign_add({"assign_to": ["crm.user1@example.com"], "doctype": "CRM Task", "name": task.name})
		# Should not raise
		assign_remove("CRM Task", task.name, "crm.user1@example.com")

	def test_add_contact_api(self):
		"""Test add_contact API function"""
		deal = create_test_deal(organization="Add Contact Org")
		contact = create_test_contact(first_name="API", last_name="User", email="api@example.com")

		# Add contact using API
		result = add_contact(deal.name, contact.name)
		self.assertTrue(result)

		# Verify contact was added
		deal.reload()
		contact_names = [c.contact for c in deal.contacts]
		self.assertIn(contact.name, contact_names)

	def test_remove_contact_api(self):
		"""Test remove_contact API function"""
		contact = create_test_contact(first_name="Remove", email="remove@example.com")
		deal = create_test_deal(organization="Remove Contact Org")
		deal.append("contacts", {"contact": contact.name})
		deal.save()

		# Verify contact exists
		deal.reload()
		self.assertEqual(len(deal.contacts), 1)

		# Remove contact using API
		result = remove_contact(deal.name, contact.name)
		self.assertTrue(result)

		# Verify contact was removed
		deal.reload()
		self.assertEqual(len(deal.contacts), 0)

	def test_set_primary_contact_api(self):
		"""Test set_primary_contact API function"""
		contact1 = create_test_contact(first_name="First", email="first@example.com")
		contact2 = create_test_contact(first_name="Second", email="second@example.com")

		deal = create_test_deal(organization="Primary API Org")
		deal.append("contacts", {"contact": contact1.name, "is_primary": 1})
		deal.append("contacts", {"contact": contact2.name})
		deal.save()

		# Change primary contact using API
		result = set_primary_contact(deal.name, contact2.name)
		self.assertTrue(result)

		# Verify primary contact was changed
		deal.reload()
		for c in deal.contacts:
			if c.contact == contact2.name:
				self.assertEqual(c.is_primary, 1)
			else:
				self.assertEqual(c.is_primary, 0)

	def test_get_deal_contacts_orders_primary_first(self):
		"""Test that get_deal_contacts pins the primary contact to the top
		regardless of the order contacts were added in"""
		contact1 = create_test_contact(first_name="Alpha", email="alpha@example.com")
		contact2 = create_test_contact(first_name="Beta", email="beta@example.com")
		contact3 = create_test_contact(first_name="Gamma", email="gamma@example.com")

		deal = create_test_deal(organization="Contact Order Org")
		deal.append("contacts", {"contact": contact1.name})
		deal.append("contacts", {"contact": contact2.name})
		deal.append("contacts", {"contact": contact3.name, "is_primary": 1})
		deal.save()

		contacts = get_deal_contacts(deal.name)

		self.assertEqual(contacts[0]["name"], contact3.name)
		self.assertEqual(contacts[0]["is_primary"], 1)
		self.assertEqual([c["name"] for c in contacts[1:]], [contact1.name, contact2.name])

	def test_get_deal_contacts_includes_all_emails_and_phones(self):
		"""Test that get_deal_contacts returns every email and phone of a
		contact, with row names the side panel needs to edit them"""
		contact = create_test_contact(
			first_name="Multi", email="multi@example.com", mobile_no="+91-9000000001"
		)
		contact.append("phone_nos", {"phone": "+91-8000000002"})
		contact.designation = "Buyer"
		contact.save(ignore_permissions=True)

		deal = create_test_deal(organization="Contact Details Org")
		deal.append("contacts", {"contact": contact.name, "is_primary": 1})
		deal.save()

		result = get_deal_contacts(deal.name)[0]

		self.assertEqual([e["email_id"] for e in result["email_ids"]], ["multi@example.com"])
		self.assertEqual([p["phone"] for p in result["phone_nos"]], ["+91-9000000001", "+91-8000000002"])
		self.assertEqual({p["name"] for p in result["phone_nos"]}, {p.name for p in contact.phone_nos})
		# the row shows the role beside the name
		self.assertEqual(result["designation"], "Buyer")

	def test_get_deal_contacts_reports_contact_write_permission(self):
		"""A deal reader without Contact write access gets can_write off, so the panel stays read-only"""
		reader = create_test_user_with_role("deal-reader@example.com", "CRM Deal")
		contact = create_test_contact(first_name="ReadOnly", email="readonly@example.com")
		deal = create_test_deal(organization="Contact Write Org", deal_owner=reader)
		deal.append("contacts", {"contact": contact.name, "is_primary": 1})
		deal.save()

		self.assertTrue(get_deal_contacts(deal.name)[0]["can_write"])

		frappe.set_user(reader)
		self.assertFalse(get_deal_contacts(deal.name)[0]["can_write"])

	def test_create_deal_api(self):
		"""Test create_deal API function"""
		deal_name = create_deal(
			{
				"organization_name": "API Deal Org",
				"annual_revenue": 500000,
				"first_name": "Deal",
				"last_name": "Creator",
				"email": "dealcreator@example.com",
				"mobile_no": "+5555555555",
			}
		)

		self.assertTrue(deal_name)

		# Verify deal was created
		deal = frappe.get_doc("CRM Deal", deal_name)
		self.assertEqual(deal.annual_revenue, 500000)
		self.assertTrue(deal.organization)
		self.assertTrue(len(deal.contacts) > 0)

		# Verify organization was created
		org = frappe.get_doc("CRM Organization", deal.organization)
		self.assertEqual(org.organization_name, "API Deal Org")

		# Verify contact was created
		contact = frappe.get_doc("Contact", deal.contacts[0].contact)
		self.assertEqual(contact.first_name, "Deal")
		self.assertEqual(contact.email_id, "dealcreator@example.com")

	def test_create_deal_with_existing_organization(self):
		"""Test create_deal with existing organization"""
		# Create organization first
		org = frappe.get_doc(
			{
				"doctype": "CRM Organization",
				"organization_name": "Existing Org",
				"annual_revenue": 2000000,
			}
		).insert()

		# Create deal with same organization name
		deal_name = create_deal(
			{
				"organization_name": "Existing Org",
				"first_name": "Existing",
				"email": "existing@example.com",
			}
		)

		deal = frappe.get_doc("CRM Deal", deal_name)
		self.assertEqual(deal.organization, org.name)

	def test_create_deal_api_propagates_no_of_employees(self):
		"""Test that no_of_employees is copied onto the organization create_deal creates"""
		deal_name = create_deal(
			{
				"organization_name": "Employees Test Org",
				"no_of_employees": "51-200",
				"first_name": "Employees",
				"email": "employeestest@example.com",
			}
		)

		deal = frappe.get_doc("CRM Deal", deal_name)
		org = frappe.get_doc("CRM Organization", deal.organization)
		self.assertEqual(org.no_of_employees, "51-200")

	def test_create_deal_with_existing_contact(self):
		"""Test create_deal with existing contact"""
		# Create contact first
		contact = create_test_contact(
			first_name="Existing", last_name="Contact", email="existingc@example.com"
		)

		# Create deal with same email
		deal_name = create_deal(
			{
				"organization_name": "Contact Existing Org",
				"first_name": "Existing",
				"email": "existingc@example.com",
			}
		)

		deal = frappe.get_doc("CRM Deal", deal_name)
		self.assertEqual(deal.contacts[0].contact, contact.name)

	def test_validate_lost_reason_required(self):
		"""Test that lost reason is required when status is Lost"""
		# Create Lost status if not exists
		if not frappe.db.exists("CRM Deal Status", "Lost"):
			frappe.get_doc({"doctype": "CRM Deal Status", "name": "Lost", "type": "Lost"}).insert()

		deal = create_test_deal(organization="Lost Deal Org")

		# Try to set status to Lost without lost_reason
		deal.status = "Lost"
		with self.assertRaises(frappe.exceptions.ValidationError) as context:
			deal.save()
		self.assertIn("reason for losing", str(context.exception))

	def test_validate_lost_reason_other(self):
		"""Test that lost_notes is required when lost_reason is Other"""
		if not frappe.db.exists("CRM Deal Status", "Lost"):
			frappe.get_doc({"doctype": "CRM Deal Status", "name": "Lost", "type": "Lost"}).insert()

		if not frappe.db.exists("CRM Lost Reason", "Other"):
			frappe.get_doc({"doctype": "CRM Lost Reason", "reason": "Other"}).insert()

		deal = create_test_deal(organization="Lost Notes Org")
		deal.status = "Lost"
		deal.lost_reason = "Other"

		with self.assertRaises(frappe.exceptions.ValidationError) as context:
			deal.save()
		self.assertIn("specify the reason", str(context.exception))

	def test_closed_date_set_on_won(self):
		"""Test that closed_date is set when status is Won"""
		if not frappe.db.exists("CRM Deal Status", "Won"):
			frappe.get_doc({"doctype": "CRM Deal Status", "name": "Won", "type": "Won"}).insert()

		deal = create_test_deal(
			organization="Won Deal Org", expected_deal_value=10000, expected_closure_date="2026-12-31"
		)
		self.assertFalse(deal.closed_date)

		deal.status = "Won"
		deal.save()

		deal.reload()
		self.assertTrue(deal.closed_date)

	def test_closed_date_cleared_when_status_changes_from_won(self):
		"""Test that closed_date is cleared when status changes from Won to an open status"""
		# Disable forecasting so deal creation doesn't require forecasting fields
		settings = frappe.get_single("FCRM Settings")
		original_value = settings.enable_forecasting
		settings.enable_forecasting = 0
		settings.save()

		try:
			if not frappe.db.exists("CRM Deal Status", "Won"):
				frappe.get_doc({"doctype": "CRM Deal Status", "name": "Won", "type": "Won"}).insert()
			if not frappe.db.exists("CRM Deal Status", "Negotiation"):
				frappe.get_doc(
					{"doctype": "CRM Deal Status", "name": "Negotiation", "type": "Open"}
				).insert()

			deal = create_test_deal(organization="Reopened Deal Org")

			deal.status = "Won"
			deal.save()

			deal.reload()
			self.assertTrue(deal.closed_date)

			deal.status = "Negotiation"
			deal.save()

			deal.reload()
			self.assertFalse(deal.closed_date)
		finally:
			# Restore original setting
			settings.enable_forecasting = original_value
			settings.save()

	def test_closed_date_kept_when_status_changes_between_open_statuses(self):
		"""Test that a manually set closed_date is not cleared when status changes between open statuses"""
		# Disable forecasting so deal creation doesn't require forecasting fields
		settings = frappe.get_single("FCRM Settings")
		original_value = settings.enable_forecasting
		settings.enable_forecasting = 0
		settings.save()

		try:
			if not frappe.db.exists("CRM Deal Status", "Negotiation"):
				frappe.get_doc(
					{"doctype": "CRM Deal Status", "name": "Negotiation", "type": "Open"}
				).insert()
			if not frappe.db.exists("CRM Deal Status", "Qualification"):
				frappe.get_doc(
					{"doctype": "CRM Deal Status", "name": "Qualification", "type": "Open"}
				).insert()

			deal = create_test_deal(organization="Manual Closed Date Org", closed_date="2026-09-15")

			deal.status = "Negotiation"
			deal.save()

			deal.reload()
			self.assertEqual(str(deal.closed_date), "2026-09-15")
		finally:
			# Restore original setting
			settings.enable_forecasting = original_value
			settings.save()
	def test_status_change_log_records_deal_status_types(self):
		"""Status change log rows store the CRM Deal Status type of each status"""
		deal = create_test_deal(organization="Status Log Org", status="Qualification")
		deal.status = "Negotiation"
		deal.save()
		deal.reload()

		qualification_type = frappe.db.get_value("CRM Deal Status", "Qualification", "type")
		negotiation_type = frappe.db.get_value("CRM Deal Status", "Negotiation", "type")
		log = deal.status_change_log
		self.assertEqual(len(log), 2)
		self.assertEqual(log[0].get("from"), "Qualification")
		self.assertEqual(log[0].from_type, qualification_type)
		self.assertEqual(log[0].to, "Negotiation")
		self.assertEqual(log[0].to_type, negotiation_type)
		self.assertEqual(log[1].get("from"), "Negotiation")
		self.assertEqual(log[1].from_type, negotiation_type)

	def test_forecasting_fields_validation(self):
		"""Test forecasting fields validation when enabled"""
		# Enable forecasting
		settings = frappe.get_single("FCRM Settings")
		original_value = settings.enable_forecasting
		settings.enable_forecasting = 1
		settings.save()

		try:
			# Should fail without expected_deal_value
			with self.assertRaises(frappe.exceptions.MandatoryError):
				create_test_deal(organization="Forecast Org")

			# Should fail without expected_closure_date
			with self.assertRaises(frappe.exceptions.MandatoryError):
				create_test_deal(organization="Forecast Org 2", expected_deal_value=5000)

			# Should succeed with both fields
			deal = create_test_deal(
				organization="Forecast Org 3",
				expected_deal_value=5000,
				expected_closure_date="2026-12-31",
			)
			self.assertTrue(deal.name)

		finally:
			# Restore original setting
			settings.enable_forecasting = original_value
			settings.save()

	def test_single_contact_auto_primary(self):
		"""Test that single contact is automatically set as primary"""
		contact = create_test_contact(first_name="Auto", email="auto@example.com")
		deal = create_test_deal(organization="Auto Primary Org")
		deal.append("contacts", {"contact": contact.name})
		deal.save()

		deal.reload()
		self.assertEqual(deal.contacts[0].is_primary, 1)

	def test_deal_takes_its_organizations_logo(self):
		organization = frappe.get_doc(
			{
				"doctype": "CRM Organization",
				"organization_name": "Logo Org",
				"organization_logo": "/files/logo.png",
			}
		).insert()
		deal = create_test_deal(organization=organization.name)
		self.assertEqual(deal.organization_logo, "/files/logo.png")

		enriched = create_test_deal(organization=organization.name, organization_logo="/files/enriched.png")
		self.assertEqual(enriched.organization_logo, "/files/enriched.png")

	def test_patch_gives_deals_their_organizations_logo(self):
		from crm.patches.v1_0.set_deal_organization_logo import execute

		organization = frappe.get_doc(
			{"doctype": "CRM Organization", "organization_name": "Patch Logo Org"}
		).insert()
		deal = create_test_deal(organization=organization.name)
		enriched = create_test_deal(organization=organization.name, organization_logo="/files/enriched.png")
		organization.db_set("organization_logo", "/files/logo.png")

		execute()

		self.assertEqual(frappe.db.get_value("CRM Deal", deal.name, "organization_logo"), "/files/logo.png")
		self.assertEqual(
			frappe.db.get_value("CRM Deal", enriched.name, "organization_logo"), "/files/enriched.png"
		)

	def test_negative_currency_fields_rejected(self):
		"""Test that Currency fields reject negative values"""
		for fieldname in ("annual_revenue", "deal_value", "expected_deal_value"):
			with self.subTest(fieldname=fieldname), self.assertRaises(frappe.NonNegativeError):
				create_test_deal(organization=f"Negative {fieldname}", **{fieldname: -100})
		with self.subTest(fieldname="total"), self.assertRaises(frappe.NonNegativeError):
			create_test_deal(products=[{"product_name": "Refund", "qty": 1, "rate": -100}])


class TestGetDealContacts(IntegrationTestCase):
	def tearDown(self) -> None:
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def test_get_deal_contacts_requires_read_permission(self):
		"""A user without read access on the deal must not get its contact PII"""
		contact = create_test_contact(
			first_name="Alice",
			last_name="Confidential",
			email="alice@example.com",
			mobile_no="+919000000000",
		)
		deal = create_test_deal(organization="Perm Test Org")
		deal.append("contacts", {"contact": contact.name})
		deal.save()

		self.assertEqual(get_deal_contacts(deal.name)[0]["name"], contact.name)

		frappe.set_user(create_test_user_without_deal_access())
		with self.assertRaises(frappe.PermissionError):
			get_deal_contacts(deal.name)

	def test_create_deal_api_requires_create_permission(self):
		frappe.set_user(create_test_user_without_deal_access())
		with self.assertRaises(frappe.PermissionError):
			create_deal(
				{"first_name": "No", "email": "noperm-deal@example.com", "organization_name": "No Perm Org"}
			)

		frappe.set_user("Administrator")
		self.assertFalse(frappe.db.exists("Contact Email", {"email_id": "noperm-deal@example.com"}))
		self.assertFalse(frappe.db.exists("CRM Organization", {"organization_name": "No Perm Org"}))

	def test_get_assignees_requires_read_permission(self):
		deal = create_test_deal(organization="Assignees Read Org")
		assign_add({"assign_to": ["crm.user1@example.com"], "doctype": "CRM Deal", "name": deal.name})

		self.assertIn("crm.user1@example.com", get_assignees("CRM Deal", deal.name))

		frappe.set_user(create_test_user_without_deal_access())
		with self.assertRaises(frappe.PermissionError):
			get_assignees("CRM Deal", deal.name)

	def test_get_linked_records_requires_read_permission(self):
		deal = create_test_deal(organization="Linked Docs Read Org")

		self.assertIn(
			deal.name,
			[d["reference_docname"] for d in get_linked_records("CRM Organization", deal.organization)],
		)

		frappe.set_user(create_test_user_without_deal_access())
		with self.assertRaises(frappe.PermissionError):
			get_linked_records("CRM Organization", deal.organization)

	def test_delete_records_leaves_linked_docs_when_parent_delete_is_denied(self):
		deal = create_test_deal(organization="Bulk Delete Org")
		task = frappe.get_doc(
			doctype="CRM Task", title="Linked task", reference_doctype="CRM Deal", reference_docname=deal.name
		).insert()

		frappe.set_user(make_user("bulk.delete@example.com", ["Sales User"]).name)
		with self.assertRaises(frappe.PermissionError):
			delete_records("CRM Deal", [deal.name], delete_linked=True)

		frappe.set_user("Administrator")
		self.assertEqual(frappe.db.get_value("CRM Task", task.name, "reference_docname"), deal.name)

	def test_get_linked_records_omits_unreadable_links(self):
		deal = create_test_deal(organization="Linked Docs Filter Org")

		frappe.set_user(create_test_user_with_role("org-reader@example.com", "CRM Organization"))
		linked = get_linked_records("CRM Organization", deal.organization)

		self.assertNotIn(deal.name, [d["reference_docname"] for d in linked])

	def test_create_deal_api_reuses_existing_organization_without_create_permission(self):
		org = create_test_deal(organization="Reused Org").organization
		organization_name = frappe.db.get_value("CRM Organization", org, "organization_name")

		frappe.set_user(create_test_user_with_role("deal-creator@example.com", "CRM Deal", create=1))
		deal_name = create_deal({"organization_name": organization_name})
		self.assertEqual(frappe.db.get_value("CRM Deal", deal_name, "organization"), org)

		with self.assertRaises(frappe.PermissionError):
			create_deal({"organization_name": "Brand New Org"})

	def test_remove_assignees_requires_read_permission(self):
		deal = create_test_deal(organization="Remove Assignment Org")
		assign_add({"assign_to": ["crm.user1@example.com"], "doctype": "CRM Deal", "name": deal.name})

		frappe.set_user(create_test_user_without_deal_access())
		with self.assertRaises(frappe.PermissionError):
			remove_assignees("CRM Deal", deal.name, ["crm.user1@example.com"])

		frappe.set_user("Administrator")
		self.assertIn("crm.user1@example.com", get_assignees("CRM Deal", deal.name))

		remove_assignees("CRM Deal", deal.name, ["crm.user1@example.com"])
		self.assertNotIn("crm.user1@example.com", get_assignees("CRM Deal", deal.name))


class TestCRMDealProductTotals(IntegrationTestCase):
	def tearDown(self) -> None:
		frappe.db.rollback()

	def test_totals_from_product_rows(self):
		deal = create_test_deal(
			products=[
				{"product_name": "Widget", "qty": 2, "rate": 100},
				{"product_name": "Gadget", "qty": 1, "rate": 50, "discount_percentage": 10},
			]
		)

		widget, gadget = deal.products
		self.assertEqual((widget.amount, widget.discount_amount, widget.net_amount), (200, 0, 200))
		self.assertEqual((gadget.amount, gadget.discount_amount, gadget.net_amount), (50, 5, 45))
		self.assertEqual((deal.total, deal.net_total), (250, 245))

	def test_record_page_save_stores_totals(self):
		"""update_record refuses read-only total and net_total; the server sets them from the rows."""
		deal = create_test_deal()

		update_record(
			"CRM Deal",
			deal.name,
			{"products": [{"product_name": "Widget", "qty": 1, "rate": 100}]},
			str(deal.modified),
		)

		stored = frappe.db.get_value("CRM Deal", deal.name, ["total", "net_total"], as_dict=True)
		self.assertEqual((stored.total, stored.net_total), (100, 100))

	def test_full_discount_leaves_net_total_zero(self):
		deal = create_test_deal(
			products=[{"product_name": "Widget", "qty": 1, "rate": 100, "discount_percentage": 100}]
		)

		self.assertEqual((deal.total, deal.net_total), (100, 0))

	def test_removing_products_clears_totals(self):
		deal = create_test_deal(products=[{"product_name": "Widget", "qty": 1, "rate": 100}])

		deal.products = []
		deal.save()

		self.assertEqual((deal.total, deal.net_total), (0, 0))

	def test_expected_deal_value_follows_net_total(self):
		frappe.db.set_single_value("FCRM Settings", "auto_update_expected_deal_value", 1)
		deal = create_test_deal(
			expected_deal_value=1,
			products=[{"product_name": "Widget", "qty": 3, "rate": 100, "discount_percentage": 10}],
		)

		self.assertEqual(deal.expected_deal_value, 270)

	def test_expected_deal_value_filled_from_products(self):
		frappe.db.set_single_value("FCRM Settings", "auto_update_expected_deal_value", 1)
		deal = create_test_deal(products=[{"product_name": "Widget", "qty": 1, "rate": 100}])

		self.assertEqual(deal.expected_deal_value, 100)

	def test_expected_deal_value_kept_without_products(self):
		frappe.db.set_single_value("FCRM Settings", "auto_update_expected_deal_value", 1)
		deal = create_test_deal(expected_deal_value=500)

		self.assertEqual(deal.expected_deal_value, 500)


def create_test_user_with_role(email, doctype, create=0):
	"""Create (or reuse) a user whose only custom role reads `doctype`, optionally with create"""
	role = f"Test {doctype} Access"
	if not frappe.db.exists("Role", role):
		frappe.get_doc({"doctype": "Role", "role_name": role, "desk_access": 1}).insert(
			ignore_permissions=True
		)

	add_permission(doctype, role, 0)
	update_permission_property(doctype, role, 0, "create", create)
	update_permission_property(doctype, role, 0, "write", create)

	if not frappe.db.exists("User", email):
		user = frappe.get_doc(
			{"doctype": "User", "email": email, "first_name": "Test", "send_welcome_email": 0}
		).insert(ignore_permissions=True)
		user.add_roles(role)
	return email


def create_test_user_without_deal_access():
	"""Create (or reuse) a user with no role granting access to CRM Deal"""
	email = "deal-noperm@example.com"
	if not frappe.db.exists("User", email):
		user = frappe.new_doc("User")
		user.email = email
		user.first_name = "No"
		user.last_name = "Perm"
		user.send_welcome_email = 0
		user.insert(ignore_permissions=True)
	return email


def create_assignment_rule(doctype, user):
	"""Replace the rules of a doctype with one that assigns every record to the user"""
	frappe.db.delete("Assignment Rule", {"document_type": doctype})
	return frappe.get_doc(
		{
			"doctype": "Assignment Rule",
			"name": f"Owner Sync {doctype}",
			"document_type": doctype,
			"assign_condition": "True",
			"rule": "Round Robin",
			"users": [{"user": user}],
			"assignment_days": [
				{"day": day}
				for day in ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
			],
		}
	).insert(ignore_permissions=True)


def create_deal_todo(deal, **kwargs):
	"""Create an open ToDo on a deal the way assign_to does, past the permission check"""
	todo = frappe.get_doc(
		{
			"doctype": "ToDo",
			"description": "Assigned",
			"reference_type": "CRM Deal",
			"reference_name": deal.name,
		}
		| kwargs
	).insert(ignore_permissions=True)
	return todo.name


def create_test_deal(**kwargs):
	"""Helper function to create a CRM Deal for testing"""
	# Create organization if provided as string
	if "organization" in kwargs and isinstance(kwargs["organization"], str):
		org_name = kwargs["organization"]
		if not frappe.db.exists("CRM Organization", {"organization_name": org_name}):
			org = frappe.get_doc({"doctype": "CRM Organization", "organization_name": org_name}).insert()
			kwargs["organization"] = org.name
		else:
			kwargs["organization"] = frappe.db.get_value(
				"CRM Organization", {"organization_name": org_name}, "name"
			)

	data = {"doctype": "CRM Deal"}
	data.update(kwargs)
	return frappe.get_doc(data).insert()


def create_test_contact(**kwargs):
	"""Helper function to create a Contact for testing"""
	contact = frappe.get_doc({"doctype": "Contact"})
	contact.update(kwargs)

	if kwargs.get("email"):
		contact.append("email_ids", {"email_id": kwargs["email"], "is_primary": 1})

	if kwargs.get("mobile_no"):
		contact.append("phone_nos", {"phone": kwargs["mobile_no"], "is_primary_mobile_no": 1})

	if kwargs.get("phone"):
		contact.append("phone_nos", {"phone": kwargs["phone"], "is_primary_phone": 1})

	contact.insert(ignore_permissions=True)
	return contact
