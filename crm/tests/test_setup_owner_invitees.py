from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from crm.api import setup
from crm.api.setup import owners
from crm.api.setup.lead_owners import LEAD_OWNER_RULE
from crm.tests.test_home import make_user

SELLER = "invitees.seller@example.com"
INVITEE = "invitees.new@example.com"
OTHER_INVITEE = "invitees.other@example.com"


def invite(email: str):
	with patch.object(frappe, "sendmail"):
		return frappe.get_doc(doctype="CRM Invitation", email=email, role="Sales User").insert(
			ignore_permissions=True
		)


def get_pick(invitation) -> str | None:
	return frappe.db.get_value("CRM Invitation", invitation.name, "lead_owner_rule")


def get_rule():
	return frappe.get_doc("Assignment Rule", LEAD_OWNER_RULE)


class TestOwnerRuleInvitees(IntegrationTestCase):
	"""Pending invitees picked in setup join the "New leads" rule when they accept."""

	def setUp(self):
		make_user(SELLER, "Sales User")
		frappe.delete_doc_if_exists("Assignment Rule", LEAD_OWNER_RULE, force=True)
		self.invitation = invite(INVITEE)
		self.other = invite(OTHER_INVITEE)

	def test_picks_are_kept_on_the_invitations_and_read_back(self):
		result = owners.save_lead_owner_rule([SELLER], invitees=[INVITEE])
		self.assertEqual((result["users"], result["invitees"]), ([SELLER], [INVITEE]))
		self.assertEqual(get_pick(self.invitation), LEAD_OWNER_RULE)
		self.assertIsNone(get_pick(self.other))
		rows = {row["email"]: row for row in setup.get_setup_status()["invitations"]}
		self.assertEqual(rows[INVITEE]["lead_owner_rule"], LEAD_OWNER_RULE)
		self.assertEqual(rows[INVITEE]["name"], self.invitation.name)

	def test_a_new_pick_moves_and_by_hand_clears_them(self):
		owners.save_lead_owner_rule([SELLER], invitees=[INVITEE])
		owners.save_lead_owner_rule([SELLER], invitees=[OTHER_INVITEE])
		self.assertEqual((get_pick(self.invitation), get_pick(self.other)), (None, LEAD_OWNER_RULE))
		result = owners.save_lead_owner_rule([], invitees=[])
		self.assertTrue(result["disabled"])
		self.assertIsNone(get_pick(self.other))

	def test_invitee_accepts_and_the_waiting_rule_turns_on(self):
		result = owners.save_lead_owner_rule([], invitees=[INVITEE])
		self.assertEqual((result["disabled"], result["users"]), (True, []))
		self.invitation.reload()
		self.invitation.accept()
		rule = get_rule()
		self.assertFalse(rule.disabled)
		self.assertEqual([row.user for row in rule.users], [INVITEE])

	def test_invitee_joins_a_running_rule(self):
		owners.save_lead_owner_rule([SELLER], invitees=[INVITEE])
		self.invitation.reload()
		self.invitation.accept()
		rule = get_rule()
		self.assertFalse(rule.disabled)
		self.assertEqual([row.user for row in rule.users], [SELLER, INVITEE])

	def test_a_rule_an_admin_turned_off_stays_off(self):
		owners.save_lead_owner_rule([SELLER], invitees=[INVITEE])
		frappe.db.set_value("Assignment Rule", LEAD_OWNER_RULE, "disabled", 1)
		self.invitation.reload()
		self.invitation.accept()
		rule = get_rule()
		self.assertTrue(rule.disabled)
		self.assertEqual([row.user for row in rule.users], [SELLER, INVITEE])

	def test_a_rule_emptied_and_turned_off_stays_off(self):
		owners.save_lead_owner_rule([SELLER], invitees=[INVITEE])
		rule = get_rule()
		rule.set("users", [])
		rule.disabled = 1
		rule.save()
		self.assertIsNone(get_pick(self.invitation))
		self.invitation.reload()
		self.invitation.accept()
		rule = get_rule()
		self.assertTrue(rule.disabled)
		self.assertEqual(rule.users, [])

	def test_a_waiting_rule_saved_again_keeps_its_picks(self):
		owners.save_lead_owner_rule([], invitees=[INVITEE])
		get_rule().save()
		self.assertEqual(get_pick(self.invitation), LEAD_OWNER_RULE)

	def test_setup_can_empty_a_running_rule_to_wait_for_invitees(self):
		owners.save_lead_owner_rule([SELLER])
		owners.save_lead_owner_rule([], invitees=[INVITEE])
		self.assertEqual(get_pick(self.invitation), LEAD_OWNER_RULE)

	def test_an_invitee_not_picked_does_not_join(self):
		owners.save_lead_owner_rule([SELLER], invitees=[INVITEE])
		self.other.reload()
		self.other.accept()
		self.assertEqual([row.user for row in get_rule().users], [SELLER])

	def test_the_pick_goes_on_accept_so_the_rule_can_be_deleted(self):
		owners.save_lead_owner_rule([SELLER], invitees=[INVITEE])
		self.invitation.reload()
		self.invitation.accept()
		self.assertIsNone(get_pick(self.invitation))
		frappe.delete_doc("Assignment Rule", LEAD_OWNER_RULE)

	def test_a_pending_pick_does_not_block_deleting_the_rule(self):
		owners.save_lead_owner_rule([SELLER], invitees=[INVITEE])
		frappe.delete_doc("Assignment Rule", LEAD_OWNER_RULE)
		self.assertIsNone(get_pick(self.invitation))
		self.invitation.reload()
		self.invitation.accept()
		self.assertEqual(self.invitation.status, "Accepted")

	def test_invitee_can_accept_after_the_rule_is_gone(self):
		owners.save_lead_owner_rule([SELLER], invitees=[INVITEE])
		frappe.db.delete("Assignment Rule", LEAD_OWNER_RULE)
		self.invitation.reload()
		self.invitation.accept()
		self.assertEqual(self.invitation.status, "Accepted")

	def test_a_rule_changed_to_another_type_is_left_alone(self):
		owners.save_lead_owner_rule([SELLER], invitees=[INVITEE])
		frappe.db.set_value("Assignment Rule", LEAD_OWNER_RULE, "rule", "Weighted Distribution")
		self.invitation.reload()
		self.invitation.accept()
		self.assertEqual([row.user for row in get_rule().users], [SELLER])

	def test_an_expired_invite_drops_its_pick(self):
		from crm.fcrm.doctype.crm_invitation.crm_invitation import expire_invitations

		owners.save_lead_owner_rule([SELLER], invitees=[INVITEE])
		frappe.db.set_value("CRM Invitation", self.invitation.name, "creation", "2020-01-01")
		expire_invitations([INVITEE])
		self.assertIsNone(get_pick(self.invitation))

	def test_emails_match_in_any_case(self):
		owners.save_lead_owner_rule([SELLER], invitees=[INVITEE.upper()])
		self.assertEqual(get_pick(self.invitation), LEAD_OWNER_RULE)

	def test_an_email_with_no_pending_invitation_fails(self):
		with self.assertRaises(frappe.ValidationError):
			owners.save_lead_owner_rule([SELLER], invitees=["nobody.invited@example.com"])

	def test_only_who_may_edit_assignment_rules_can_save(self):
		self.addCleanup(frappe.set_user, "Administrator")
		frappe.set_user(SELLER)
		with self.assertRaises(frappe.PermissionError):
			owners.save_lead_owner_rule([], invitees=[])
