# Copyright (c) 2024, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

from unittest.mock import patch
from urllib.parse import urlparse

import frappe
from frappe.email.doctype.email_queue.email_queue import EmailQueue
from frappe.tests import IntegrationTestCase
from frappe.utils import add_days, get_user_by_email, now

from crm.permissions.test_org_hierarchy import make_user
from crm.tests import (
	OTHER_HOST,
	get_linked_urls,
	get_queued_email_html,
	make_default_outgoing_email_account,
	request_from_other_host,
)


class TestCRMInvitation(IntegrationTestCase):
	def make_invitation(self, email="invitee@example.com", role="Sales User"):
		"""Create a Pending invitation without actually sending an email."""
		with patch.object(frappe, "sendmail"):
			return frappe.get_doc(
				doctype="CRM Invitation",
				email=email,
				role=role,
			).insert(ignore_permissions=True)

	def test_new_invitation_is_pending_with_key(self):
		invitation = self.make_invitation()
		self.assertEqual(invitation.status, "Pending")
		self.assertTrue(invitation.key)
		self.assertEqual(invitation.invited_by, frappe.session.user)

	def test_invite_email_uses_the_site_host_not_the_request_host(self):
		make_default_outgoing_email_account("_Test Invitation", "invitations@example.com")
		# queue the email but do not send it: sending commits
		with request_from_other_host(), patch.object(EmailQueue, "send"):
			invitation = frappe.get_doc(
				doctype="CRM Invitation", email="invitee@example.com", role="Sales User"
			)
			invitation.insert(ignore_permissions=True)
		html = get_queued_email_html("invitee@example.com")
		self.assertNotIn(OTHER_HOST, html)
		invite_links = [url for url in get_linked_urls(html) if invitation.key in url]
		self.assertEqual(len(invite_links), 1)
		self.assertEqual(urlparse(invite_links[0]).hostname, frappe.local.site)

	def test_accept_pending_invitation(self):
		invitation = self.make_invitation()

		invitation.accept()

		self.assertEqual(invitation.status, "Accepted")
		self.assertTrue(invitation.accepted_at)
		self.assertTrue(frappe.db.exists("User", invitation.email))

	def test_accept_clears_key(self):
		"""The key is wiped after acceptance so the invite link cannot be reused."""
		invitation = self.make_invitation()

		invitation.accept()

		self.assertIsNone(invitation.key)
		self.assertFalse(frappe.db.get_value("CRM Invitation", invitation.name, "key"))

	def test_accept_already_accepted_raises(self):
		"""An already-accepted invitation cannot be accepted again."""
		invitation = self.make_invitation()
		invitation.accept()

		invitation.reload()
		with self.assertRaises(frappe.ValidationError):
			invitation.accept()

	def test_accept_expired_invitation_raises(self):
		invitation = self.make_invitation()
		invitation.status = "Expired"
		invitation.save(ignore_permissions=True)

		with self.assertRaises(frappe.ValidationError):
			invitation.accept()

	def test_accept_reports_newly_created_user(self):
		invitation = self.make_invitation(email="brand-new@example.com")

		_user, is_new_user = invitation.accept()
		self.assertTrue(is_new_user)
		self.assertEqual(frappe.db.get_value("User", invitation.email, "default_app"), "crm")

	def test_accept_reports_existing_user(self):
		frappe.get_doc(
			doctype="User",
			user_type="System User",
			email="already-there@example.com",
			send_welcome_email=0,
			first_name="Already There",
		).insert(ignore_permissions=True)
		invitation = self.make_invitation(email="already-there@example.com")

		_user, is_new_user = invitation.accept()
		self.assertFalse(is_new_user)

	def test_accept_invitation_sends_new_user_to_set_password(self):
		"""A new user must set a password instead of being logged in directly."""
		from crm.api import accept_invitation

		invitation = self.make_invitation(email="new-invitee@example.com")

		accept_invitation(key=invitation.key)

		self.assertEqual(frappe.local.response["type"], "redirect")
		self.assertIn("/update-password?key=", frappe.local.response["location"])

	def test_accept_invitation_with_used_link_shows_expired_page(self):
		"""Opening the link again after accepting shows a page, not an error."""
		from crm.api import accept_invitation

		invitation = self.make_invitation(email="used-link@example.com")
		key = invitation.key
		invitation.accept()

		accept_invitation(key=key)

		self.assertEqual(frappe.local.response["type"], "page")
		self.assertEqual(frappe.local.response["http_status_code"], 410)

	def test_accept_invitation_with_expired_link_shows_expired_page(self):
		from crm.api import accept_invitation

		invitation = self.make_invitation(email="expired-link@example.com")
		invitation.status = "Expired"
		invitation.save(ignore_permissions=True)

		accept_invitation(key=invitation.key)

		self.assertEqual(frappe.local.response["type"], "page")
		self.assertEqual(frappe.db.get_value("CRM Invitation", invitation.name, "status"), "Expired")
		self.assertFalse(frappe.db.exists("User", invitation.email))

	def make_user(self, email, *roles):
		user = frappe.get_doc(
			doctype="User",
			user_type="System User",
			email=email,
			send_welcome_email=0,
			first_name=email.split("@")[0],
		).insert(ignore_permissions=True)
		if roles:
			user.add_roles(*roles)
		return user

	def test_accept_invitation_sends_existing_user_to_login(self):
		"""An existing user must sign in first, the key alone does not accept or log in."""
		from crm.api import accept_invitation

		self.make_user("existing-invitee@example.com")
		invitation = self.make_invitation(email="existing-invitee@example.com")

		with patch.object(frappe.local, "login_manager", create=True) as login_manager:
			accept_invitation(key=invitation.key)

		login_manager.login_as.assert_not_called()
		self.assertTrue(frappe.local.response["location"].startswith("/login?redirect-to="))
		self.assertEqual(frappe.db.get_value("CRM Invitation", invitation.name, "status"), "Pending")

	def test_accept_invitation_sends_signed_in_existing_user_to_crm(self):
		from crm.api import accept_invitation

		self.make_user("self-invitee@example.com")
		invitation = self.make_invitation(email="self-invitee@example.com")
		frappe.set_user("self-invitee@example.com")
		self.addCleanup(frappe.set_user, "Administrator")

		accept_invitation(key=invitation.key)

		self.assertEqual(frappe.local.response["location"], "/crm")
		self.assertEqual(frappe.db.get_value("CRM Invitation", invitation.name, "status"), "Accepted")

	def test_sales_manager_cannot_desk_accept_for_existing_user(self):
		self.make_user("desk-target@example.com")
		invitation = self.make_invitation(email="desk-target@example.com")
		self.make_user("desk-sales-manager@example.com", "Sales Manager", "Sales User")
		frappe.set_user("desk-sales-manager@example.com")
		self.addCleanup(frappe.set_user, "Administrator")

		with self.assertRaises(frappe.PermissionError):
			invitation.accept_invitation()

	def test_desk_accept_mails_new_user_a_set_password_link(self):
		invitation = self.make_invitation(email="desk-invitee@example.com")

		with patch("frappe.core.doctype.user.user.User.send_welcome_mail_to_user") as welcome_mail:
			invitation.accept_invitation()

		welcome_mail.assert_called_once()

	def test_desk_accept_does_not_mail_existing_user(self):
		frappe.get_doc(
			doctype="User",
			user_type="System User",
			email="desk-existing@example.com",
			send_welcome_email=0,
			first_name="Desk Existing",
		).insert(ignore_permissions=True)
		invitation = self.make_invitation(email="desk-existing@example.com")

		with patch("frappe.core.doctype.user.user.User.send_welcome_mail_to_user") as welcome_mail:
			invitation.accept_invitation()

		welcome_mail.assert_not_called()

	def test_expire_invitations_expires_old_pending_invites(self):
		from crm.fcrm.doctype.crm_invitation.crm_invitation import expire_invitations

		invitation = self.make_invitation(email="stale@example.com")
		frappe.db.set_value(
			"CRM Invitation", invitation.name, "creation", add_days(now(), -4), update_modified=False
		)

		expire_invitations()

		self.assertEqual(frappe.db.get_value("CRM Invitation", invitation.name, "status"), "Expired")

	def test_accept_grants_role_to_user(self):
		invitation = self.make_invitation(email="manager@example.com", role="Sales Manager")

		invitation.accept()

		user = frappe.get_doc("User", invitation.email)
		user_roles = {r.role for r in user.roles}
		self.assertIn("Sales Manager", user_roles)
		self.assertIn("Sales User", user_roles)

	def set_sales_manager(self):
		frappe.set_user(make_user("invitation.manager@example.com", ["Sales Manager"]).name)
		self.addCleanup(frappe.set_user, "Administrator")

	def test_sales_manager_can_only_invite_sales_users(self):
		self.set_sales_manager()

		for role in ("System Manager", "Sales Manager"):
			with self.assertRaises(frappe.PermissionError):
				self.insert_as_session_user(email=f"{role.split()[0].lower()}@example.com", role=role)

		invitation = self.insert_as_session_user(email="sales.user@example.com", role="Sales User")
		self.assertTrue(frappe.db.get_value("CRM Invitation", invitation.name, "key"))

	def test_system_manager_can_invite_any_role(self):
		for role in ("System Manager", "Sales Manager", "Sales User"):
			invitation = self.insert_as_session_user(
				email=f"{role.split()[0].lower()}@example.com", role=role
			)
			self.assertTrue(invitation.key)

	def test_role_and_email_cannot_change_after_insert(self):
		invitation = self.make_invitation(email="sales.user@example.com")
		self.set_sales_manager()

		invitation = frappe.get_doc("CRM Invitation", invitation.name)
		invitation.role = "System Manager"
		with self.assertRaises(frappe.CannotChangeConstantError):
			invitation.save()

		invitation.reload()
		invitation.email = "other@example.com"
		with self.assertRaises(frappe.CannotChangeConstantError):
			invitation.save()

	def test_a_closed_invitation_cannot_be_reopened(self):
		invitation = self.make_invitation(role="System Manager")
		self.set_sales_manager()
		for status in ("Expired", "Accepted"):
			with self.subTest(status=status):
				invitation.db_set("status", status)
				doc = frappe.get_doc("CRM Invitation", invitation.name)
				doc.status = "Pending"
				with self.assertRaises(frappe.ValidationError):
					doc.save()

	def test_key_is_only_exposed_through_the_invite(self):
		from frappe.client import get as client_get

		invitation = self.make_invitation(email="sales.user@example.com")
		key = invitation.key
		self.set_sales_manager()

		self.assertNotIn("key", client_get("CRM Invitation", invitation.name))

		doc = frappe.get_doc("CRM Invitation", invitation.name)
		doc.key = "changed"
		doc.save()
		self.assertEqual(frappe.db.get_value("CRM Invitation", invitation.name, "key"), key)

	def test_guest_can_accept_system_manager_invite(self):
		from crm.api import accept_invitation

		invitation = self.make_invitation(email="admin.invitee@example.com", role="System Manager")
		frappe.set_user("Guest")
		self.addCleanup(frappe.set_user, "Administrator")

		accept_invitation(key=invitation.key)

		frappe.set_user("Administrator")
		self.assertEqual(frappe.db.get_value("CRM Invitation", invitation.name, "status"), "Accepted")

	def insert_as_session_user(self, email, role):
		with patch.object(frappe, "sendmail"):
			return frappe.get_doc(doctype="CRM Invitation", email=email, role=role).insert()

	def test_invite_by_email_reinvites_after_expiry(self):
		from crm.api import invite_by_email

		expired = self.make_invitation(email="expired.invitee@example.com")
		frappe.db.set_value("CRM Invitation", expired.name, "status", "Expired")
		self.make_invitation(email="pending.invitee@example.com")

		with patch.object(frappe, "sendmail"):
			result = invite_by_email("expired.invitee@example.com, pending.invitee@example.com", "Sales User")

		self.assertEqual(result["to_invite"], ["expired.invitee@example.com"])
		self.assertEqual(result["existing_invites"], ["pending.invitee@example.com"])
		self.assertTrue(
			frappe.db.exists("CRM Invitation", {"email": "expired.invitee@example.com", "status": "Pending"})
		)

	def test_invite_by_email_reinvites_when_pending_invitation_is_past_expiry(self):
		"""The daily expiry job may not have run yet, so a stale Pending invite must not block a new one."""
		from crm.api.team import invite_by_email

		stale = self.make_invitation(email="stale.invitee@example.com")
		frappe.db.set_value(
			"CRM Invitation", stale.name, "creation", add_days(now(), -4), update_modified=False
		)

		with patch.object(frappe, "sendmail"):
			result = invite_by_email("stale.invitee@example.com", "Sales User")

		self.assertEqual(result["to_invite"], ["stale.invitee@example.com"])
		self.assertEqual(frappe.db.get_value("CRM Invitation", stale.name, "status"), "Expired")

	def test_accept_finds_an_existing_user_by_email(self):
		from frappe.core.doctype.user.test_user import test_user

		with test_user(roles=[], generated_id=True) as user:
			invitation = self.make_invitation(email=user.email)

			accepted_user, is_new_user = invitation.accept()
			self.assertFalse(is_new_user)
			self.assertEqual(accepted_user.name, user.name)
			self.assertIn("Sales User", frappe.get_roles(user.name))

	def test_accept_invitation_finds_the_user_by_email(self):
		from frappe.core.doctype.user.test_user import test_user

		from crm.api import accept_invitation

		with test_user(roles=[], generated_id=True) as user:
			invitation = self.make_invitation(email=user.email)
			# the invitee is signed in as themselves, so they aren't sent to log in again
			frappe.set_user(user.name)
			self.addCleanup(frappe.set_user, "Administrator")
			accept_invitation(key=invitation.key)
			frappe.set_user("Administrator")

			self.assertEqual(frappe.local.response["location"], "/crm")
			self.assertEqual(frappe.db.get_value("CRM Invitation", invitation.name, "status"), "Accepted")

		# a new user gets a random ID too, outside tests
		invitation = self.make_invitation(email="hashed-invitee@example.com")
		with new_users_get_random_ids():
			accept_invitation(key=invitation.key)

		self.assertNotEqual(get_user_by_email("hashed-invitee@example.com"), "hashed-invitee@example.com")
		self.assertIn("/update-password?key=", frappe.local.response["location"])

	def test_standard_users_cannot_be_invited(self):
		email = frappe.db.get_value("User", "Administrator", "email")

		with self.assertRaises(frappe.ValidationError):
			self.make_invitation(email=email)


def new_users_get_random_ids():
	"""CRM's tests keep a new user's email as their ID; give users created in the code a random ID."""
	from frappe.core.doctype.user.user import User

	autoname = User.autoname

	def autoname_with_random_id(doc):
		doc.flags.random_id = True
		autoname(doc)

	return patch.object(User, "autoname", autoname_with_random_id)
