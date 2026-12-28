# Copyright (c) 2024, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import get_user_by_email

from crm.api.setup.lead_owners import add_invitee_to_rule
from crm.api.team.roles import add_flow_role_on_joining, validate_no_role_profile
from crm.utils.site_url import get_site_url


class CRMInvitation(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		accepted_at: DF.Datetime | None
		email: DF.Data
		email_sent_at: DF.Datetime | None
		invited_by: DF.Link | None
		key: DF.Data | None
		lead_owner_rule: DF.Link | None
		role: DF.Literal["", "Sales User", "Sales Manager", "System Manager"]
		status: DF.Literal["", "Pending", "Accepted", "Expired"]
	# end: auto-generated types

	def before_insert(self):
		frappe.utils.validate_email_address(self.email, True)
		self.validate_existing_user()

		self.invited_by = frappe.session.user
		self.status = "Pending"

	def validate(self):
		if self.is_new():
			validate_can_invite(self.role)
			# not in before_insert, permlevel fields are reset right after it for users without access
			self.key = frappe.generate_hash(length=12)
		else:
			self.validate_not_reopened()
		if (
			self.lead_owner_rule
			and self.has_value_changed("lead_owner_rule")
			and not self.flags.ignore_permissions
		):
			frappe.has_permission("Assignment Rule", "write", self.lead_owner_rule, throw=True)

	def validate_not_reopened(self):
		before = self.get_doc_before_save()
		if before.status != "Pending" and self.status != before.status:
			frappe.throw(_("This invitation is closed. Send a new one instead."))

	def after_insert(self):
		self.invite_via_email()

	def invite_via_email(self):
		invite_link = get_site_url(f"/api/method/crm.api.accept_invitation?key={self.key}")
		if frappe.local.dev_server:
			print(f"Invite link for {self.email}: {invite_link}")  # nosemgrep

		title = "Frappe CRM"
		template = "crm_invitation"

		frappe.sendmail(
			recipients=self.email,
			subject=f"You have been invited to join {title}",
			template=template,
			args={"title": title, "invite_link": invite_link},
			now=True,
		)
		self.db_set("email_sent_at", frappe.utils.now())

	@frappe.whitelist()
	def accept_invitation(self):
		frappe.only_for(["System Manager", "Sales Manager"], True)
		if get_user_by_email(self.email):
			frappe.only_for("System Manager")
		user, is_new_user = self.accept()
		if is_new_user:
			# the invitee was not around to set a password, mail them a link to do it
			user.send_welcome_mail_to_user()

	def accept(self):
		"""Give the invitee's user the role, creating the user if needed. Return (user, is_new_user)."""
		# a request can send its own values for this document, so read the saved ones
		status, lead_owner_rule = frappe.db.get_value(
			self.doctype, self.name, ["status", "lead_owner_rule"]
		) or (None, None)
		if status != "Pending":
			frappe.throw(_("Invalid or expired key"))

		user, is_new_user = self.create_user_if_not_exists()
		if not is_new_user:
			validate_no_role_profile(user)
		add_flow_role_on_joining(user)
		user.append_roles(self.role)
		if self.role == "System Manager":
			user.append_roles("Sales Manager", "Sales User")
		elif self.role == "Sales Manager":
			user.append_roles("Sales User")
		if self.role == "Sales User":
			self.update_module_in_user(user, "FCRM")
		user.save(ignore_permissions=True)

		# the pick ends with the invite, so it never blocks deleting the rule; links are
		# checked before validate, so a rule deleted meanwhile must not reach the save
		self.lead_owner_rule = None
		self.status = "Accepted"
		self.accepted_at = frappe.utils.now()
		self.key = None
		self.save(ignore_permissions=True)
		if lead_owner_rule:
			add_invitee_to_rule(lead_owner_rule, user.name)

		return user, is_new_user

	def update_module_in_user(self, user, module):
		block_modules = frappe.get_all(
			"Module Def",
			fields=["name as module"],
			filters={"name": ["!=", module]},
		)

		if block_modules:
			user.set("block_modules", block_modules)

	def validate_existing_user(self):
		user = get_user_by_email(self.email, include_standard_users=True)

		if user in frappe.STANDARD_USERS:
			frappe.throw(_("Standard users can't be invited"))

		# the invite would be accepted but the role never applied, so fail early
		if user:
			validate_no_role_profile(frappe.get_doc("User", user))

	def create_user_if_not_exists(self):
		if not (existing_user := get_user_by_email(self.email)):
			first_name = self.email.split("@")[0].title()
			user = frappe.get_doc(
				doctype="User",
				user_type="System User",
				email=self.email,
				send_welcome_email=0,
				first_name=first_name,
				default_app="crm",
			).insert(ignore_permissions=True)
			return user, True

		return frappe.get_doc("User", existing_user), False


def validate_can_invite(role: str):
	if role not in ("System Manager", "Sales Manager", "Sales User"):
		frappe.throw(_("Cannot invite for this role"), frappe.PermissionError)

	if role != "Sales User" and "System Manager" not in frappe.get_roles():
		frappe.throw(_("You are not allowed to invite {0}").format(_(role)), frappe.PermissionError)


def expire_invitations(emails: list[str] | None = None):
	"""expire invitations after 3 days"""
	from frappe.utils import add_days, now

	days = 3
	filters = {"status": "Pending", "creation": ["<", add_days(now(), -days)]}
	if emails:
		filters["email"] = ["in", emails]
	invitations_to_expire = frappe.db.get_all("CRM Invitation", filters=filters)
	for invitation in invitations_to_expire:
		invitation = frappe.get_doc("CRM Invitation", invitation.name)
		invitation.status = "Expired"
		invitation.lead_owner_rule = None
		invitation.save(ignore_permissions=True)
