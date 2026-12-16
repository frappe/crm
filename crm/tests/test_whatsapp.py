# Copyright (c) 2024, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

import random
from contextlib import contextmanager
from unittest.mock import MagicMock, call, patch

import frappe
from frappe.tests import IntegrationTestCase, UnitTestCase

from crm.api.integrations.ui import is_whatsapp_enabled, is_whatsapp_installed
from crm.api.whatsapp import (
	ALLOWED_WHATSAPP_ROLES,
	CONFIRM_PARAM,
	LEAD_SOURCE,
	WhatsAppRecipientChangeError,
	_get_phone_number_from_profile,
	_link_profile_to_crm_entities,
	add_roles,
	count_conversation,
	guard_doc_recipient_change,
	guard_recipient_change,
	installed,
	update_reference_modified,
	validate,
	validate_access,
)
from crm.patches.v1_0.add_whatsapp_lead_source import execute as add_whatsapp_lead_source
from crm.tests import requires_whatsapp

COUNT = "crm.api.whatsapp.count_conversation"
OLD = "+91 98765 43220"
NEW = "+91 98765 43221"


@contextmanager
def confirmed():
	frappe.form_dict[CONFIRM_PARAM] = 1
	try:
		yield
	finally:
		frappe.form_dict.pop(CONFIRM_PARAM, None)


class TestWhatsAppHooks(UnitTestCase):
	def tearDown(self):
		frappe.db.rollback()

	# --- validate() ---

	def test_validate_sets_reference_when_contact_found(self):
		"""validate() links the doc when a matching Contact/Lead is found"""
		doc = MagicMock()
		doc.direction = "Incoming"
		doc.reference_doctype = None
		doc.reference_docname = None

		with (
			patch(
				"crm.api.whatsapp._get_phone_number_from_profile",
				return_value="+15551234567",
			),
			patch("crm.api.whatsapp._is_crm_account", return_value=True),
			patch("crm.api.whatsapp._link_profile_to_crm_entities"),
			patch(
				"crm.api.whatsapp.find_contact_lead_or_deal_from_number",
				return_value=("LEAD-0001", "CRM Lead"),
			),
		):
			validate(doc, None)

		self.assertEqual(doc.reference_doctype, "CRM Lead")
		self.assertEqual(doc.reference_docname, "LEAD-0001")

	def test_validate_skips_reference_when_no_contact_found(self):
		"""validate() leaves reference fields untouched when number is unknown"""
		doc = MagicMock()
		doc.direction = "Incoming"
		doc.reference_doctype = None
		doc.reference_docname = None

		with (
			patch(
				"crm.api.whatsapp._get_phone_number_from_profile",
				return_value="+15559999999",
			),
			patch("crm.api.whatsapp._is_crm_account", return_value=True),
			patch("crm.api.whatsapp._link_profile_to_crm_entities"),
			patch("crm.api.whatsapp._quick_create_target", return_value=None),
			patch(
				"crm.api.whatsapp.find_contact_lead_or_deal_from_number",
				return_value=(None, None),
			),
		):
			validate(doc, None)

		self.assertIsNone(doc.reference_doctype)
		self.assertIsNone(doc.reference_docname)

	def test_validate_logs_error_on_exception(self):
		"""validate() catches lookup exceptions and logs them instead of raising"""
		doc = MagicMock()
		doc.direction = "Incoming"
		doc.reference_doctype = None
		doc.reference_docname = None

		with (
			patch(
				"crm.api.whatsapp._get_phone_number_from_profile",
				return_value="invalid-number",
			),
			patch("crm.api.whatsapp._is_crm_account", return_value=True),
			patch("crm.api.whatsapp._link_profile_to_crm_entities"),
			patch(
				"crm.api.whatsapp.find_contact_lead_or_deal_from_number",
				side_effect=Exception("parse error"),
			),
			patch("frappe.log_error") as mock_log,
		):
			validate(doc, None)  # must not raise

		mock_log.assert_called_once()

	# --- _get_phone_number_from_profile() ---

	def test_phone_number_is_none_without_a_profile(self):
		self.assertIsNone(_get_phone_number_from_profile(frappe._dict(to=None)))

		with patch("frappe.db.exists", return_value=False):
			self.assertIsNone(_get_phone_number_from_profile(frappe._dict(to="missing")))

	def test_phone_number_comes_from_the_profile(self):
		with (
			patch("frappe.db.exists", return_value=True),
			patch("frappe.db.get_value", return_value=OLD) as mock_get_value,
		):
			self.assertEqual(_get_phone_number_from_profile(frappe._dict(to="PROFILE-1")), OLD)

		mock_get_value.assert_called_once_with("WA Profile", "PROFILE-1", "phone_number")

	# --- _link_profile_to_crm_entities() ---

	def _link_profile(self, profile, matches):
		with (
			patch("frappe.db.exists", return_value=True),
			patch("frappe.db.get_value", return_value=OLD),
			patch("crm.api.whatsapp.find_by_phone", return_value=matches),
			patch("frappe.get_doc", return_value=profile),
		):
			_link_profile_to_crm_entities(frappe._dict(to="PROFILE-1"))

	def test_link_profile_adds_only_missing_links(self):
		profile = MagicMock()
		profile.links = [frappe._dict(link_doctype="CRM Lead", link_name="LEAD-1")]

		self._link_profile(
			profile,
			[{"doctype": "CRM Lead", "docname": "LEAD-1"}, {"doctype": "CRM Deal", "docname": "DEAL-1"}],
		)

		profile.append.assert_called_once_with(
			"links", {"link_doctype": "CRM Deal", "link_name": "DEAL-1", "link_title": "DEAL-1"}
		)
		profile.save.assert_called_once()

	def test_link_profile_does_not_save_when_already_linked(self):
		profile = MagicMock()
		profile.links = [frappe._dict(link_doctype="CRM Lead", link_name="LEAD-1")]

		self._link_profile(profile, [{"doctype": "CRM Lead", "docname": "LEAD-1"}])

		profile.save.assert_not_called()

	def test_link_profile_logs_error_instead_of_raising(self):
		with (
			patch("frappe.db.exists", side_effect=Exception("db down")),
			patch("frappe.log_error") as mock_log,
		):
			_link_profile_to_crm_entities(frappe._dict(to="PROFILE-1"))

		mock_log.assert_called_once()


class TestUpdateReferenceModified(IntegrationTestCase):
	def setUp(self):
		frappe.db.set_single_value("FCRM Settings", "update_timestamp_on_new_communication", 1)
		self.lead = frappe.get_doc(
			{"doctype": "CRM Lead", "first_name": "Touch", "mobile_no": "+91 98765 43299"}
		).insert(ignore_permissions=True)
		frappe.db.set_value(
			"CRM Lead", self.lead.name, "modified", "2026-01-01 00:00:00", update_modified=False
		)

	def tearDown(self):
		frappe.db.rollback()

	def _modified(self):
		return str(frappe.db.get_value("CRM Lead", self.lead.name, "modified"))

	def _message(self, **values):
		return frappe._dict(
			{
				"direction": "Incoming",
				"reference_doctype": "CRM Lead",
				"reference_docname": self.lead.name,
				**values,
			}
		)

	def test_received_message_bumps_the_lead(self):
		update_reference_modified(self._message())
		self.assertNotEqual(self._modified(), "2026-01-01 00:00:00")

	def test_sent_message_bumps_the_lead(self):
		update_reference_modified(self._message(direction="Outgoing"))
		self.assertNotEqual(self._modified(), "2026-01-01 00:00:00")

	def test_message_on_another_doctype_is_ignored(self):
		with patch("frappe.db.set_value") as mock_set:
			update_reference_modified(self._message(reference_doctype="Contact"))
		mock_set.assert_not_called()

	def test_setting_off_leaves_the_lead(self):
		frappe.db.set_single_value("FCRM Settings", "update_timestamp_on_new_communication", 0)
		update_reference_modified(self._message())
		self.assertEqual(self._modified(), "2026-01-01 00:00:00")

	@requires_whatsapp
	def test_reply_submitted_from_the_webhook_bumps_the_lead(self):
		account = frappe.get_doc(
			{
				"doctype": "WA Account",
				"account_name": f"_Test Modified {frappe.generate_hash(length=5)}",
				"app": "crm",
				"status": "Active",
				"phone_id": frappe.generate_hash(length=8),
			}
		).insert()
		profile = frappe.get_doc(
			{"doctype": "WA Profile", "whatsapp_account": account.name, "phone_number": self.lead.mobile_no}
		).insert()
		message = frappe.get_doc(
			{
				"doctype": "WA Message",
				"direction": "Incoming",
				"status": "Sent",
				"whatsapp_account": account.name,
				"to": profile.name,
				"message": "Hi",
			}
		)
		message.flags.ignore_permissions = True
		message.submit()

		self.assertEqual(message.reference_docname, self.lead.name)
		self.assertNotEqual(self._modified(), "2026-01-01 00:00:00")


class TestIsWhatsAppEnabled(IntegrationTestCase):
	def tearDown(self):
		frappe.db.rollback()

	def _account(self, app: str, disabled: int = 0) -> str:
		return (
			frappe.get_doc(
				{
					"doctype": "WA Account",
					"account_name": f"_Test Enabled {frappe.generate_hash(length=5)}",
					"app": app,
					"phone_id": frappe.generate_hash(length=8),
					"disabled": disabled,
				}
			)
			.insert()
			.name
		)

	def _disable_existing_crm_accounts(self):
		frappe.db.set_value("WA Account", {"app": "crm"}, "disabled", 1)

	def test_disabled_when_settings_doctype_missing(self):
		with patch("frappe.db.exists", return_value=False):
			self.assertFalse(is_whatsapp_enabled())

	@requires_whatsapp
	def test_enabled_with_an_enabled_crm_account(self):
		self._disable_existing_crm_accounts()
		self._account("crm")
		self.assertTrue(is_whatsapp_enabled())

	@requires_whatsapp
	def test_disabled_with_only_another_apps_account(self):
		self._disable_existing_crm_accounts()
		self._account("whatsapp")
		self.assertFalse(is_whatsapp_enabled())

	@requires_whatsapp
	def test_disabled_crm_account_does_not_count(self):
		self._disable_existing_crm_accounts()
		self._account("crm", disabled=1)
		self.assertFalse(is_whatsapp_enabled())


class TestIsWhatsAppInstalled(UnitTestCase):
	def test_installed_when_settings_doctype_exists(self):
		with patch("frappe.db.exists", return_value=True):
			self.assertTrue(is_whatsapp_installed())

	def test_not_installed_without_settings_doctype(self):
		with patch("frappe.db.exists", return_value=False):
			self.assertFalse(is_whatsapp_installed())


class TestAddRoles(UnitTestCase):
	def test_skipped_when_whatsapp_is_not_installed(self):
		with (
			patch("frappe.get_installed_apps", return_value=["frappe", "crm"]),
			patch("crm.api.whatsapp.add_permission") as mock_add,
		):
			add_roles()

		mock_add.assert_not_called()

	def test_adds_permissions_only_for_roles_without_them(self):
		with (
			patch("frappe.get_installed_apps", return_value=["frappe", "crm", "whatsapp"]),
			patch(
				"frappe.db.exists",
				side_effect=lambda doctype, filters: doctype == "DocType" or filters["role"] == "Sales User",
			),
			patch("crm.api.whatsapp.add_permission") as mock_add,
			patch("crm.api.whatsapp.update_permission_property"),
		):
			add_roles()

		self.assertEqual(
			mock_add.call_args_list,
			[
				*(
					call(doctype, "Sales Manager", 0, "write")
					for doctype in ("WA Message", "WA Template", "WA Settings", "WA Profile")
				),
				call("WA Account", "Sales Manager", 0, "read"),
				call("WA Flow", "Sales Manager", 0, "read"),
			],
		)

	@requires_whatsapp
	def test_doctypes_the_installed_whatsapp_lacks_are_skipped(self):
		self.assertEqual(installed(["WA Account", "WA Not In This Release"]), ["WA Account"])

	@requires_whatsapp
	def test_sales_roles_can_read_but_not_write_accounts_and_flows(self):
		add_roles()

		for doctype in installed(["WA Account", "WA Flow"]):
			for role in ("Sales Manager", "Sales User"):
				perm = frappe.db.get_value(
					"Custom DocPerm",
					{"parent": doctype, "role": role, "permlevel": 0},
					["read", "write", "create", "delete"],
					as_dict=True,
				)
				self.assertEqual(perm, {"read": 1, "write": 0, "create": 0, "delete": 0}, (doctype, role))


class TestValidateAccess(UnitTestCase):
	"""Registered as the WhatsApp app's `whatsapp_access_guard` hook, so this role check is
	what gates that app's whitelisted endpoints for CRM users."""

	def test_raises_for_user_without_an_allowed_role(self):
		with patch("frappe.get_roles", return_value=["All", "Guest"]):
			with self.assertRaises(frappe.PermissionError):
				validate_access()

	def test_passes_for_each_allowed_role(self):
		for role in ALLOWED_WHATSAPP_ROLES:
			with self.subTest(role=role):
				with patch("frappe.get_roles", return_value=["All", role]):
					self.assertIsNone(validate_access())


class TestGuardRecipientChange(UnitTestCase):
	def test_record_without_a_number_is_allowed(self):
		with patch(COUNT) as count:
			guard_recipient_change("CRM Lead", "LEAD-1", None, NEW)
		count.assert_not_called()

	def test_same_number_in_another_format_is_allowed(self):
		with patch(COUNT) as count:
			guard_recipient_change("CRM Lead", "LEAD-1", OLD, "919876543220")
		count.assert_not_called()

	def test_number_without_a_conversation_is_allowed(self):
		with patch(COUNT, return_value=0):
			guard_recipient_change("CRM Lead", "LEAD-1", OLD, NEW)

	@requires_whatsapp
	def test_moving_off_a_number_with_a_conversation_is_refused(self):
		with patch(COUNT, return_value=3), self.assertRaises(WhatsAppRecipientChangeError) as refused:
			guard_recipient_change("CRM Deal", "DEAL-1", OLD, NEW)

		message = str(refused.exception)
		self.assertIn(OLD, message)
		self.assertIn(NEW, message)
		self.assertIn("3", message)

	@requires_whatsapp
	def test_clearing_the_number_says_they_can_no_longer_be_messaged(self):
		with patch(COUNT, return_value=1), self.assertRaises(WhatsAppRecipientChangeError) as refused:
			guard_recipient_change("CRM Lead", "LEAD-1", OLD, "")

		self.assertIn("won't be able to message them", str(refused.exception))

	def test_confirmed_request_is_allowed(self):
		with patch(COUNT, return_value=3), confirmed():
			guard_recipient_change("CRM Lead", "LEAD-1", OLD, NEW)

	def test_data_import_is_not_blocked(self):
		with patch(COUNT, return_value=3), patch.dict(frappe.flags, {"in_import": True}):
			guard_recipient_change("CRM Lead", "LEAD-1", OLD, NEW)

	def test_site_without_whatsapp_is_allowed(self):
		with (
			patch("crm.api.integrations.ui.is_whatsapp_installed", return_value=False),
			patch(COUNT) as count,
		):
			guard_recipient_change("CRM Lead", "LEAD-1", OLD, NEW)
		count.assert_not_called()


@requires_whatsapp
class TestRecipientChangePaths(IntegrationTestCase):
	"""Every path that moves a Lead or Deal off its number has to go through the guard."""

	def _contact(self, mobile_no: str):
		contact = frappe.get_doc(
			{"doctype": "Contact", "first_name": "Recipient", "last_name": frappe.generate_hash(length=5)}
		)
		contact.append("phone_nos", {"phone": mobile_no, "is_primary_mobile_no": 1})
		return contact.insert()

	def _deal(self, *contacts):
		org = frappe.get_doc(
			{"doctype": "CRM Organization", "organization_name": frappe.generate_hash(length=6)}
		).insert()
		deal = frappe.get_doc(
			{"doctype": "CRM Deal", "organization": org.name, "deal_owner": "Administrator"}
		)
		for index, contact in enumerate(contacts):
			deal.append("contacts", {"contact": contact.name, "is_primary": int(index == 0)})
		return deal.insert()

	def test_lead_number_change(self):
		lead = frappe.get_doc(
			{
				"doctype": "CRM Lead",
				"first_name": "Recipient",
				"mobile_no": OLD,
				"lead_owner": "Administrator",
			}
		).insert()

		with patch(COUNT, return_value=2):
			lead.mobile_no = NEW
			self.assertRaises(WhatsAppRecipientChangeError, lead.save)

			lead.reload()
			lead.mobile_no = NEW
			with confirmed():
				lead.save()

		self.assertEqual(frappe.db.get_value("CRM Lead", lead.name, "mobile_no"), NEW)

	def test_removing_the_deal_contact(self):
		from crm.api.deal import remove_contact

		contact = self._contact(OLD)
		deal = self._deal(contact)

		with patch(COUNT, return_value=2):
			self.assertRaises(WhatsAppRecipientChangeError, remove_contact, deal.name, contact.name)
			frappe.clear_document_cache("CRM Deal", deal.name)
			with confirmed():
				remove_contact(deal.name, contact.name)

		self.assertFalse(frappe.db.get_value("CRM Deal", deal.name, "mobile_no"))

	def test_last_other_contact_taking_over_as_primary(self):
		from crm.api.deal import remove_contact

		first, second = self._contact(OLD), self._contact(NEW)
		deal = self._deal(first, second)

		with patch(COUNT, return_value=2), self.assertRaises(WhatsAppRecipientChangeError) as refused:
			remove_contact(deal.name, first.name)

		self.assertIn(NEW, str(refused.exception))

	def test_setting_another_primary_contact(self):
		from crm.api.deal import set_primary_contact

		first, second = self._contact(OLD), self._contact(NEW)
		deal = self._deal(first, second)

		with patch(COUNT, return_value=2):
			self.assertRaises(WhatsAppRecipientChangeError, set_primary_contact, deal.name, second.name)
			with confirmed():
				set_primary_contact(deal.name, second.name)

		self.assertEqual(frappe.db.get_value("CRM Deal", deal.name, "mobile_no"), NEW)

	def test_contact_number_change_carried_to_its_deal(self):
		contact = self._contact(OLD)
		deal = self._deal(contact)

		contact.reload()
		contact.phone_nos[0].phone = NEW
		with patch(COUNT, return_value=2):
			self.assertRaises(WhatsAppRecipientChangeError, contact.save)

			contact.reload()
			contact.phone_nos[0].phone = NEW
			with confirmed():
				contact.save()

		self.assertEqual(frappe.db.get_value("CRM Deal", deal.name, "mobile_no"), NEW)
		version = frappe.get_last_doc("Version", filters={"ref_doctype": "CRM Deal", "docname": deal.name})
		self.assertIn(["mobile_no", OLD, NEW], frappe.parse_json(version.data)["changed"])

	def test_unlinking_a_contact_is_not_silently_skipped(self):
		from crm.api.record import unlink_records

		contact = self._contact(OLD)
		deal = self._deal(contact)

		with patch(COUNT, return_value=2):
			self.assertRaises(
				WhatsAppRecipientChangeError,
				unlink_records,
				[{"doctype": "CRM Deal", "docname": deal.name}],
				remove_contact=True,
			)


class TestGuardDocRecipientChange(UnitTestCase):
	def _doc(self, before):
		doc = MagicMock(doctype="CRM Lead", mobile_no=NEW)
		doc.name = "LEAD-1"
		doc.is_new.return_value = before is None
		doc.get_doc_before_save.return_value = before
		return doc

	def test_new_record_is_not_checked(self):
		with patch("crm.api.whatsapp.guard_recipient_change") as guard:
			guard_doc_recipient_change(self._doc(None))

		guard.assert_not_called()

	def test_saved_record_is_checked_against_its_previous_number(self):
		with patch("crm.api.whatsapp.guard_recipient_change") as guard:
			guard_doc_recipient_change(self._doc(frappe._dict(mobile_no=OLD)))

		guard.assert_called_once_with("CRM Lead", "LEAD-1", OLD, NEW)


@requires_whatsapp
class TestCountConversation(IntegrationTestCase):
	def _profile(self, phone_number: str) -> str:
		profile = frappe.get_doc(
			{"doctype": "WA Profile", "name": frappe.generate_hash(length=10), "phone_number": phone_number}
		)
		profile.db_insert()
		return profile.name

	def _messages(self, count: int, to: str, doctype: str, docname: str):
		for _ in range(count):
			frappe.get_doc(
				{
					"doctype": "WA Message",
					"name": frappe.generate_hash(length=10),
					"to": to,
					"reference_doctype": doctype,
					"reference_docname": docname,
				}
			).db_insert()

	def setUp(self):
		self.lead = f"LEAD-{frappe.generate_hash(length=6)}"
		self.deal = f"DEAL-{frappe.generate_hash(length=6)}"
		old = self._profile(OLD)
		old_other_format = self._profile("919876543220")
		self._messages(2, old, "CRM Lead", self.lead)
		self._messages(1, old_other_format, "CRM Lead", self.lead)
		self._messages(4, self._profile(NEW), "CRM Lead", self.lead)
		self._messages(1, old, "CRM Deal", self.deal)

	def test_counts_the_number_in_any_format(self):
		self.assertEqual(count_conversation("CRM Lead", self.lead, OLD), 3)

	def test_deal_includes_the_messages_of_its_lead(self):
		with patch("frappe.db.get_value", return_value=self.lead):
			self.assertEqual(count_conversation("CRM Deal", self.deal, OLD), 4)

	def test_no_number_counts_nothing(self):
		self.assertEqual(count_conversation("CRM Lead", self.lead, ""), 0)

	def _link(self, profile: str, doctype: str, docname: str):
		frappe.get_doc(
			{
				"doctype": "Dynamic Link",
				"name": frappe.generate_hash(length=10),
				"parenttype": "WA Profile",
				"parentfield": "links",
				"parent": profile,
				"link_doctype": doctype,
				"link_name": docname,
			}
		).db_insert()

	def test_counts_messages_of_a_linked_conversation_with_the_number(self):
		linked = self._profile(OLD)
		self._link(linked, "CRM Lead", self.lead)
		self._messages(2, linked, None, None)

		self.assertEqual(count_conversation("CRM Lead", self.lead, OLD), 5)

	def test_referenced_message_on_a_linked_conversation_counts_once(self):
		linked = self._profile(OLD)
		self._link(linked, "CRM Lead", self.lead)
		self._messages(1, linked, "CRM Lead", self.lead)

		self.assertEqual(count_conversation("CRM Lead", self.lead, OLD), 4)

	def test_linked_conversation_counts_what_the_user_can_read(self):
		linked = self._profile(OLD)
		self._link(linked, "CRM Lead", self.lead)
		readable, hidden = (self._lead() for _ in range(2))
		self._messages(2, linked, "CRM Lead", hidden)
		self._messages(1, linked, "CRM Lead", readable)
		self._messages(1, linked, "CRM Lead", f"LEAD-{frappe.generate_hash(length=6)}")

		with patch("frappe.has_permission", side_effect=lambda doctype, ptype, name: name != hidden):
			self.assertEqual(count_conversation("CRM Lead", self.lead, OLD), 5)

	def _lead(self) -> str:
		lead = frappe.get_doc({"doctype": "CRM Lead", "name": f"LEAD-{frappe.generate_hash(length=6)}"})
		lead.db_insert()
		return lead.name

	def test_linked_conversation_with_another_number_is_not_counted(self):
		other = self._profile("+91 98765 43299")
		self._link(other, "CRM Lead", self.lead)
		self._messages(3, other, None, None)

		self.assertEqual(count_conversation("CRM Lead", self.lead, OLD), 3)


@requires_whatsapp
class TestLeadFromIncomingWhatsApp(IntegrationTestCase):
	"""A CRM account whose `append_to` is CRM Lead or CRM Deal gets one for each new sender,
	stamped with the WhatsApp source. CRM creates these itself: they are managed doctypes."""

	def setUp(self):
		add_whatsapp_lead_source()
		self.number = f"+9198765{random.randint(10000, 99999)}"

	def tearDown(self):
		frappe.db.rollback()

	def _message(self, target=None, direction="Incoming", profile_name="Asha", app="crm"):
		account = frappe.get_doc(
			{
				"doctype": "WA Account",
				"account_name": f"_Test Lead Source {frappe.generate_hash(length=5)}",
				"app": app,
				"status": "Active",
				"phone_id": frappe.generate_hash(length=8),
				**(target or {}),
			}
		).insert()
		profile = frappe.get_doc(
			{
				"doctype": "WA Profile",
				"whatsapp_account": account.name,
				"phone_number": self.number,
				"profile_name": profile_name,
			}
		).insert()
		return frappe.get_doc(
			{
				"doctype": "WA Message",
				"direction": direction,
				"whatsapp_account": account.name,
				"to": profile.name,
				"message": "Hi, tell me more",
			}
		)

	def _lead_target(self, **mapping):
		return {
			"append_to": "CRM Lead",
			"sender_field": "mobile_no",
			"sender_name_field": "first_name",
			**mapping,
		}

	def _leads(self):
		return frappe.get_all("CRM Lead", filters={"mobile_no": self.number}, pluck="name")

	def test_unknown_sender_becomes_a_lead_with_the_whatsapp_source(self):
		doc = self._message(self._lead_target(message_field="company_description"))

		validate(doc, None)

		lead = frappe.get_doc("CRM Lead", doc.reference_docname)
		self.assertEqual(doc.reference_doctype, "CRM Lead")
		self.assertEqual(lead.source, LEAD_SOURCE)
		self.assertEqual(lead.mobile_no, self.number)
		self.assertEqual(lead.first_name, "Asha")
		self.assertEqual(lead.company_description, "Hi, tell me more")

	def test_lead_without_mappings_uses_the_lead_defaults(self):
		doc = self._message({"append_to": "CRM Lead"})

		validate(doc, None)

		lead = frappe.get_doc("CRM Lead", doc.reference_docname)
		self.assertEqual(lead.mobile_no, self.number)
		self.assertEqual(lead.first_name, "Asha")

	def test_account_without_append_to_leaves_the_message_unlinked(self):
		doc = self._message()

		validate(doc, None)

		self.assertFalse(doc.reference_docname)
		self.assertEqual(self._leads(), [])

	def test_outgoing_message_never_creates_a_lead(self):
		doc = self._message(self._lead_target(), direction="Outgoing")

		validate(doc, None)

		self.assertEqual(self._leads(), [])

	def test_known_number_is_linked_instead_of_duplicated(self):
		existing = frappe.get_doc(
			{"doctype": "CRM Lead", "first_name": "Known", "mobile_no": self.number}
		).insert()
		doc = self._message(self._lead_target())

		validate(doc, None)

		self.assertEqual(doc.reference_docname, existing.name)
		self.assertEqual(self._leads(), [existing.name])

	def test_incoming_message_keeps_the_reference_it_arrived_with(self):
		"""A Flow response is linked by the whatsapp app to the Deal that sent the form."""
		frappe.get_doc({"doctype": "CRM Lead", "first_name": "Known", "mobile_no": self.number}).insert()
		deal = frappe.get_doc({"doctype": "CRM Deal", "first_name": "Asha"}).insert()
		doc = self._message(self._lead_target())
		doc.reference_doctype, doc.reference_docname = "CRM Deal", deal.name

		validate(doc, None)

		self.assertEqual((doc.reference_doctype, doc.reference_docname), ("CRM Deal", deal.name))

	def test_unknown_sender_becomes_a_deal_with_the_sender_as_primary_contact(self):
		doc = self._message({"append_to": "CRM Deal"})

		validate(doc, None)

		deal = frappe.get_doc("CRM Deal", doc.reference_docname)
		self.assertEqual(doc.reference_doctype, "CRM Deal")
		self.assertEqual(deal.source, LEAD_SOURCE)
		self.assertEqual(deal.mobile_no, self.number)
		self.assertEqual(deal.first_name, "Asha")
		self.assertEqual(frappe.db.get_value("Contact", deal.contacts[0].contact, "first_name"), "Asha")
		self.assertEqual(self._leads(), [])

	def test_deal_reuses_the_contact_that_has_the_number(self):
		contact = frappe.get_doc(
			{"doctype": "Contact", "first_name": "Known", "phone_nos": [{"phone": self.number}]}
		).insert()
		doc = self._message({"append_to": "CRM Deal"})

		with patch("crm.api.whatsapp.find_contact_lead_or_deal_from_number", return_value=(None, None)):
			validate(doc, None)

		deal = frappe.get_doc("CRM Deal", doc.reference_docname)
		self.assertEqual(deal.contacts[0].contact, contact.name)

	def test_message_on_another_apps_account_is_not_filed_or_linked(self):
		existing = frappe.get_doc(
			{"doctype": "CRM Lead", "first_name": "Known", "mobile_no": self.number}
		).insert()
		doc = self._message(app="whatsapp")

		validate(doc, None)

		self.assertFalse(doc.reference_docname)
		links = frappe.get_all(
			"Dynamic Link",
			filters={"parenttype": "WA Profile", "parent": doc.to, "link_name": existing.name},
		)
		self.assertEqual(links, [])
