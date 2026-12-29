# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

"""Integrations act with the user's own access, and keep provider secrets with the provider."""

from unittest.mock import MagicMock, patch

import frappe
from frappe.model.workflow import WorkflowPermissionError
from frappe.utils.password import set_encrypted_password

from crm.fcrm.doctype.crm_lead.crm_lead import convert_to_deal
from crm.integrations.erpnext import doc_share, quotation_deal
from crm.integrations.exotel import handler
from crm.tests import CRMTestCase

SELLER = "integration-seller@example.com"
APPROVER = "integration-approver@example.com"
ERPNEXT = "ERPNext CRM Settings"


class TestProductShares(CRMTestCase):
	def may_mirror(self, rights, **share):
		doc = frappe._dict(doctype="DocShare", flags=frappe._dict(), read=1, **share)
		with (
			patch.object(doc_share.MirrorSync, "get_target", return_value=("Item", "ITEM-1")),
			patch.object(frappe, "has_permission", side_effect=lambda _dt, right, **kwargs: right in rights),
		):
			return doc_share._may_mirror(doc_share._sync(doc))

	def test_a_share_is_copied_with_the_rights_the_user_has_on_the_item(self):
		self.assertTrue(self.may_mirror({"share", "read"}))
		self.assertTrue(self.may_mirror({"share", "read", "write"}, write=1))
		self.assertFalse(self.may_mirror({"share", "read"}, write=1))
		self.assertFalse(self.may_mirror({"read", "write"}))

	def change(self, handler, mirror, before=None, may_mirror=True, **rights):
		"""The rights left on the Item's share, None when it is deleted."""
		mirror = frappe._dict(share_doctype="Item", flags=frappe._dict(), save=MagicMock(), **mirror)
		mirror.delete = MagicMock()
		doc = frappe._dict(
			doctype="DocShare",
			share_doctype="CRM Product",
			flags=frappe._dict(),
			get_doc_before_save=lambda: before and frappe._dict(before, share_doctype="CRM Product"),
			**rights,
		)
		sync = doc_share.MirrorSync
		with (
			patch.object(sync, "find_mirror", return_value=mirror),
			patch.object(sync, "should_mirror", return_value=True),
			patch.object(sync, "sync_active", return_value=True),
			patch.object(sync, "create_mirror"),
			patch.object(doc_share, "_may_mirror", return_value=may_mirror),
		):
			handler(doc)
		return None if mirror.delete.called else {r for r in doc_share.RIGHTS if mirror.get(r)}

	def test_a_right_taken_away_is_taken_away_on_the_item_too(self):
		full = {"read": 1, "write": 1}
		self.assertEqual(
			self.change(doc_share.on_update, full, before=full, may_mirror=False, read=1, write=0), {"read"}
		)
		self.assertIsNone(self.change(doc_share.on_trash, full, **full))

	def test_a_share_for_another_user_leaves_the_first_user_without_it(self):
		full = {"read": 1, "write": 1}
		before = {**full, "user": "first@example.com"}
		self.assertIsNone(
			self.change(doc_share.before_validate, full, before=before, user="second@example.com", **full)
		)

	def test_rights_from_a_share_of_the_item_stay(self):
		full = {"read": 1, "write": 1}
		self.assertEqual(self.change(doc_share.after_insert, full, read=1), {"read", "write"})
		self.assertEqual(self.change(doc_share.on_trash, full, read=1), {"write"})


class TestQuotationDeal(CRMTestCase):
	def setUp(self):
		self.deal = frappe.get_doc(doctype="CRM Deal", organization_name="Quote Org")
		self.deal.insert(ignore_mandatory=True)

	def validate(self, can_read, before=None, **values):
		quotation = frappe._dict(
			flags=frappe._dict(),
			is_new=lambda: before is None,
			get_doc_before_save=lambda: before,
			**values,
		)
		with patch.object(frappe, "has_permission", return_value=can_read):
			quotation_deal.validate_quotation_deal(quotation)
		return quotation.crm_deal

	def test_a_user_links_a_deal_they_can_read(self):
		self.assertEqual(self.validate(True, crm_deal=self.deal.name), self.deal.name)
		self.assertIsNone(self.validate(False, crm_deal=self.deal.name))

	def test_an_amendment_keeps_the_link_for_a_user_who_may_amend(self):
		for can_amend, expected in ((True, self.deal.name), (False, None)):
			quotation = frappe._dict(
				flags=frappe._dict(), is_new=lambda: True, amended_from="QTN-1", crm_deal=self.deal.name
			)
			with (
				patch.object(frappe.db, "exists", return_value=True),
				patch.object(frappe, "get_meta"),
				patch.object(frappe.db, "get_value", return_value=frappe._dict(crm_deal=self.deal.name)),
				patch.object(
					frappe,
					"has_permission",
					side_effect=lambda dt, *args, **kw: dt == "Quotation" and can_amend,
				),
			):
				quotation_deal.validate_quotation_deal(quotation)
			self.assertEqual(quotation.crm_deal, expected)

	def test_a_quotation_without_a_deal_needs_no_deal_fields(self):
		quotation = frappe._dict(flags=frappe._dict(), quotation_to="Customer", amended_from="QTN-1")
		with patch.object(quotation_deal, "get_previous_link") as previous:
			quotation_deal.validate_quotation_deal(quotation)
		previous.assert_not_called()

	def test_a_deal_is_the_party_for_a_user_who_can_read_it(self):
		party = {"quotation_to": "CRM Deal", "party_name": self.deal.name}
		self.validate(True, **party)
		self.validate(False, frappe._dict(party), **party)
		self.assertRaises(frappe.PermissionError, self.validate, False, **party)

	def test_a_saved_link_stays_for_a_user_who_cannot_read_the_deal(self):
		before = frappe._dict(crm_deal=self.deal.name)
		self.assertEqual(self.validate(False, before, crm_deal=self.deal.name), self.deal.name)


class TestERPNextSecret(CRMTestCase):
	def setUp(self):
		frappe.db.set_single_value(ERPNEXT, "erpnext_site_url", "https://erp.example.com")
		set_encrypted_password(ERPNEXT, ERPNEXT, "saved-secret", "api_secret")
		self.settings = frappe.get_doc(ERPNEXT)
		self.settings.api_secret = "*" * 12

	def test_the_saved_secret_works_for_the_saved_site(self):
		self.settings.erpnext_site_url = "https://erp.example.com/"
		self.settings.validate_secret_for_site()

	def test_a_new_site_needs_the_secret_again(self):
		self.settings.erpnext_site_url = "https://new-erp.example.com"
		self.assertRaises(frappe.ValidationError, self.settings.validate_secret_for_site)
		self.settings.api_secret = "new-secret"
		self.settings.validate_secret_for_site()


class TestExotelSecrets(CRMTestCase):
	def test_subdomain_is_an_exotel_address(self):
		settings = frappe.get_doc("CRM Exotel Settings")
		for subdomain in ("api.exotel.com", "api.in.exotel.com", "twilix.exotel.in"):
			settings.subdomain = subdomain
			settings.validate_subdomain()
		settings.subdomain = "api.example.com"
		self.assertRaises(frappe.ValidationError, settings.validate_subdomain)

	def test_the_address_of_a_request_has_no_credentials(self):
		settings = frappe._dict(
			subdomain="api.exotel.com", account_sid="acme", api_key="key", get_password=lambda field: "token"
		)
		with patch.object(handler, "get_exotel_settings", return_value=settings):
			self.assertEqual(
				handler.get_exotel_endpoint("Calls/1.json"),
				"https://api.exotel.com/v1/Accounts/acme/Calls/1.json",
			)
			self.assertEqual(handler.get_exotel_auth(), ("key", "token"))

	def test_the_request_log_has_the_call_and_no_webhook_token(self):
		frappe.db.set_single_value("CRM Exotel Settings", "enabled", 1)
		frappe.db.set_single_value("CRM Exotel Settings", "webhook_verify_token", "test-token")
		request = frappe._dict(args={"key": "test-token"}, headers={})
		with (
			patch.object(frappe.local, "request", request, create=True),
			patch("frappe.publish_realtime"),
			patch.object(frappe.db, "commit"),
		):
			handler.handle_request(key="test-token", CallSid="log-test", Status="free")
		log = frappe.get_last_doc("Integration Request", {"integration_request_service": "Exotel"})
		self.assertIn("log-test", log.data)
		self.assertNotIn("test-token", log.data)


class TestConversionStatus(CRMTestCase):
	def setUp(self):
		# an assignment email is sent at once in tests, and sending it commits
		self.enterContext(patch("frappe.sendmail"))
		for email, role in ((SELLER, "Sales User"), (APPROVER, "Sales Manager")):
			if not frappe.db.exists("User", email):
				frappe.get_doc(
					doctype="User", email=email, first_name="Integration", send_welcome_email=0
				).insert(ignore_permissions=True)
			frappe.get_doc("User", email).add_roles("Sales User", role)
		self.lead = frappe.get_doc(
			doctype="CRM Lead", first_name="Workflow", organization="Workflow Org", lead_owner=SELLER
		).insert()

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()
		frappe.clear_cache(doctype="CRM Lead")
		frappe.cache.delete_key("workflow")

	def make_workflow(self):
		states = [self.lead.status, "Qualified"]
		for state in states:
			if not frappe.db.exists("Workflow State", state):
				frappe.get_doc(doctype="Workflow State", workflow_state_name=state).insert()
		if not frappe.db.exists("Workflow Action Master", "Approve"):
			frappe.get_doc(doctype="Workflow Action Master", workflow_action_name="Approve").insert()
		frappe.get_doc(
			doctype="Workflow",
			workflow_name="_Test Lead Approval",
			document_type="CRM Lead",
			workflow_state_field="status",
			is_active=1,
			states=[{"state": state, "allow_edit": "Sales User"} for state in states],
			transitions=[
				{
					"state": states[0],
					"action": "Approve",
					"next_state": "Qualified",
					"allowed": "Sales Manager",
					"allow_self_approval": 1,
				}
			],
		).insert()

	def test_a_conversion_is_in_the_status_log(self):
		before = self.lead.status
		with self.set_user(SELLER):
			convert_to_deal(self.lead.name)
		self.lead.reload()
		self.assertEqual(self.lead.status, "Qualified")
		self.assertEqual(
			next((row.get("from"), row.to) for row in self.lead.status_change_log), (before, "Qualified")
		)

	def test_a_conversion_follows_the_workflow_on_the_status(self):
		self.make_workflow()
		with self.set_user(SELLER):
			self.assertRaises(WorkflowPermissionError, convert_to_deal, self.lead.name)
		self.assertFalse(frappe.db.exists("CRM Deal", {"lead": self.lead.name}))
		with self.set_user(APPROVER):
			self.assertTrue(convert_to_deal(self.lead.name))
