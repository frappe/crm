import random

import frappe
from frappe.tests import IntegrationTestCase

from crm.api.whatsapp_conversation import ConversationHeldError, crm_conversations, holder, move
from crm.tests import requires_whatsapp


@requires_whatsapp
class WhatsAppConversationCase(IntegrationTestCase):
	def setUp(self):
		self.number = f"+9198765{random.randint(10000, 99999)}"
		self.account = self._account("crm")
		self.profile = self._profile(self.account)

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def _account(self, app: str, **fields) -> str:
		return (
			frappe.get_doc(
				{
					"doctype": "WA Account",
					"account_name": f"_Test Conversation {frappe.generate_hash(length=5)}",
					"app": app,
					"status": "Active",
					"phone_id": frappe.generate_hash(length=8),
					**fields,
				}
			)
			.insert()
			.name
		)

	def _profile(self, account: str, phone_number: str | None = None) -> str:
		return (
			frappe.get_doc(
				{
					"doctype": "WA Profile",
					"whatsapp_account": account,
					"phone_number": phone_number or self.number,
					"profile_name": "Asha",
				}
			)
			.insert()
			.name
		)

	def _lead(self, first_name: str = "Asha", mobile_no: str | None = None) -> str:
		return (
			frappe.get_doc({"doctype": "CRM Lead", "first_name": first_name, "mobile_no": mobile_no})
			.insert()
			.name
		)

	def _contact(self, number: str | None = None) -> str:
		contact = frappe.get_doc(
			{"doctype": "Contact", "first_name": "Asha", "last_name": frappe.generate_hash(length=5)}
		)
		contact.append("phone_nos", {"phone": number or self.number, "is_primary_mobile_no": 1})
		return contact.insert().name

	def _deal(self, *contacts: str) -> str:
		"""The first contact is the primary one."""
		org = frappe.get_doc(
			{"doctype": "CRM Organization", "organization_name": frappe.generate_hash(length=6)}
		).insert()
		deal = frappe.get_doc({"doctype": "CRM Deal", "organization": org.name})
		for index, contact in enumerate(contacts):
			deal.append("contacts", {"contact": contact, "is_primary": int(index == 0)})
		return deal.insert().name

	def _quick_create_leads(self) -> None:
		self.account = self._account("crm", append_to="CRM Lead")
		self.profile = self._profile(self.account)

	def _receive(self, profile: str | None = None):
		profile = profile or self.profile
		message = frappe.get_doc(
			{
				"doctype": "WA Message",
				"direction": "Incoming",
				"status": "Sent",
				"whatsapp_account": frappe.db.get_value("WA Profile", profile, "whatsapp_account"),
				"to": profile,
				"message": "Hi",
			}
		)
		message.flags.ignore_permissions = True
		message.submit()
		return message

	def _links(self, profile: str | None = None) -> set[tuple[str, str]]:
		links = frappe.get_doc("WA Profile", profile or self.profile).links
		return {(link.link_doctype, link.link_name) for link in links}

	def _held(self, profile: str | None = None) -> set[tuple[str, str]]:
		return {link for link in self._links(profile) if link[0] != "Contact"}

	def _legacy_link(self, doctype: str, docname: str, profile: str | None = None) -> None:
		frappe.get_doc(
			{
				"doctype": "Dynamic Link",
				"name": frappe.generate_hash(length=10),
				"parenttype": "WA Profile",
				"parentfield": "links",
				"parent": profile or self.profile,
				"link_doctype": doctype,
				"link_name": docname,
			}
		).db_insert()

	def _hold(self, profile: str, doctype: str, docname: str, messages: int = 0) -> None:
		move(profile, doctype, docname)
		for _ in range(messages):
			frappe.get_doc(
				{
					"doctype": "WA Message",
					"name": frappe.generate_hash(length=10),
					"to": profile,
					"reference_doctype": doctype,
					"reference_docname": docname,
				}
			).db_insert()

	def _sales_user(self) -> str:
		return (
			frappe.get_doc(
				{
					"doctype": "User",
					"email": f"wa-sales-{frappe.generate_hash(length=6)}@example.com",
					"first_name": "Sales",
					"send_welcome_email": 0,
					"roles": [{"role": "Sales User"}],
				}
			)
			.insert(ignore_permissions=True)
			.name
		)


class TestSingleHolder(WhatsAppConversationCase):
	def link(self, doctype: str, docname: str, profile: str | None = None) -> None:
		from whatsapp.whatsapp.doctype.wa_profile.wa_profile import link_profile

		link_profile(profile or self.profile, doctype, docname)

	def test_first_record_link_is_allowed(self):
		lead = self._lead()

		self.link("CRM Lead", lead)

		self.assertEqual(self._links(), {("CRM Lead", lead)})

	def test_send_path_cannot_add_a_second_record(self):
		self.link("CRM Lead", self._lead())

		with self.assertRaises(ConversationHeldError):
			self.link("CRM Lead", self._lead("Ravi"))

	def test_contact_links_are_not_limited(self):
		lead, contact = self._lead(), self._contact()
		self.link("CRM Lead", lead)

		self.link("Contact", contact)

		self.assertEqual(self._links(), {("CRM Lead", lead), ("Contact", contact)})

	def test_legacy_profile_with_several_records_still_saves(self):
		self._legacy_link("CRM Lead", self._lead())
		self._legacy_link("CRM Lead", self._lead("Ravi"))
		profile = frappe.get_doc("WA Profile", self.profile)
		profile.profile_name = "Asha R"

		profile.save()

	def test_refusal_names_the_holder_for_a_reader(self):
		self.link("CRM Lead", self._lead("Asha Holder"))

		with self.assertRaisesRegex(ConversationHeldError, "Asha Holder"):
			self.link("CRM Lead", self._lead("Ravi"))

	def test_refusal_hides_the_holder_from_a_non_reader(self):
		lead, other = self._lead("Asha Holder"), self._lead("Ravi")
		self.link("CRM Lead", lead)
		frappe.set_user(self._user_without_crm_roles())

		with self.assertRaises(ConversationHeldError) as refusal:
			self.link("CRM Lead", other)

		message = str(refusal.exception)
		self.assertIn("a record you cannot open", message)
		self.assertNotIn("Asha Holder", message)
		self.assertNotIn(lead, message)

	def test_another_apps_account_is_ignored(self):
		profile = self._profile(self._account("whatsapp"))
		first, second = self._lead(), self._lead("Ravi")
		self.link("CRM Lead", first, profile)

		self.link("CRM Lead", second, profile)

		self.assertEqual(self._links(profile), {("CRM Lead", first), ("CRM Lead", second)})

	def test_patches_may_merge_links(self):
		self.link("CRM Lead", self._lead())
		frappe.flags.in_patch = True
		self.addCleanup(setattr, frappe.flags, "in_patch", False)

		self.link("CRM Lead", self._lead("Ravi"))

	def _user_without_crm_roles(self) -> str:
		return (
			frappe.get_doc(
				{
					"doctype": "User",
					"email": f"wa-outsider-{frappe.generate_hash(length=6)}@example.com",
					"first_name": "Outsider",
					"send_welcome_email": 0,
				}
			)
			.insert(ignore_permissions=True)
			.name
		)


class TestMove(WhatsAppConversationCase):
	def test_move_swaps_the_holder_and_keeps_contacts(self):
		lead, other, contact = self._lead(), self._lead("Ravi"), self._contact()
		self._legacy_link("CRM Lead", lead)
		self._legacy_link("Contact", contact)

		move(self.profile, "CRM Lead", other)

		self.assertEqual(self._links(), {("CRM Lead", other), ("Contact", contact)})

	def test_move_leaves_only_the_target_on_a_legacy_profile(self):
		lead, other = self._lead(), self._lead("Ravi")
		self._legacy_link("CRM Lead", lead)
		self._legacy_link("CRM Lead", other)

		move(self.profile, "CRM Lead", other)

		self.assertEqual(self._links(), {("CRM Lead", other)})


class TestLookups(WhatsAppConversationCase):
	def test_holder_is_the_lead_or_deal_link(self):
		lead = self._lead()
		self._legacy_link("Contact", self._contact())
		self.assertIsNone(holder(self.profile))

		self._legacy_link("CRM Lead", lead)

		self.assertEqual(holder(self.profile), ("CRM Lead", lead))

	def test_link_to_a_deleted_record_holds_nothing(self):
		lead = self._lead()
		self._legacy_link("CRM Lead", lead)
		frappe.db.delete("CRM Lead", lead)

		self.assertIsNone(holder(self.profile))

	def test_crm_conversations_match_the_number_in_any_format_on_crm_accounts_only(self):
		other_crm_account = self._profile(self._account("crm"))
		self._profile(self._account("whatsapp"))
		spaced = f"{self.number[:3]} {self.number[3:8]} {self.number[8:]}"

		self.assertEqual(set(crm_conversations(spaced)), {self.profile, other_crm_account})
