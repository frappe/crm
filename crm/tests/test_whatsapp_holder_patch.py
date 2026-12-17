import frappe
from frappe.utils import add_to_date, now_datetime

from crm.patches.v1_0.keep_whatsapp_chats_on_one_record import execute
from crm.tests.test_whatsapp_conversation import WhatsAppConversationCase


class TestKeepChatsOnOneRecord(WhatsAppConversationCase):
	"""Before #4246 a profile linked every lead and deal that ever had its number."""

	def _message(self, doctype: str, docname: str, minutes_ago: int) -> None:
		frappe.get_doc(
			{
				"doctype": "WA Message",
				"name": frappe.generate_hash(length=10),
				"to": self.profile,
				"reference_doctype": doctype,
				"reference_docname": docname,
				"creation": add_to_date(now_datetime(), minutes=-minutes_ago),
			}
		).db_insert()

	def _touch(self, doctype: str, docname: str, minutes_ago: int) -> None:
		frappe.db.set_value(
			doctype,
			docname,
			"modified",
			add_to_date(now_datetime(), minutes=-minutes_ago),
			update_modified=False,
		)

	def _plain_deal(self, status_type: str = "Open") -> str:
		deal = self._deal(self._contact())
		status = frappe.db.get_value("CRM Deal Status", {"type": status_type})
		frappe.db.set_value("CRM Deal", deal, "status", status, update_modified=False)
		return deal

	def _converted_lead(self) -> tuple[str, str]:
		lead = self._lead()
		deal = self._plain_deal()
		frappe.db.set_value("CRM Lead", lead, "converted", 1, update_modified=False)
		frappe.db.set_value("CRM Deal", deal, "lead", lead, update_modified=False)
		return lead, deal

	def test_newest_message_reference_is_kept(self):
		lead, deal = self._lead(), self._plain_deal()
		self._legacy_link("CRM Deal", deal)
		self._legacy_link("CRM Lead", lead)
		self._message("CRM Deal", deal, minutes_ago=10)
		self._message("CRM Lead", lead, minutes_ago=5)

		execute()

		self.assertEqual(self._held(), {("CRM Lead", lead)})

	def test_newest_reference_to_a_converted_lead_keeps_its_deal(self):
		lead, deal = self._converted_lead()
		other = self._plain_deal()
		self._legacy_link("CRM Lead", lead)
		self._legacy_link("CRM Deal", other)
		self._message("CRM Lead", lead, minutes_ago=1)

		execute()

		self.assertEqual(self._held(), {("CRM Deal", deal)})

	def test_newest_reference_outside_the_links_is_ignored(self):
		deal, unlinked = self._plain_deal("Won"), self._lead()
		lead = self._lead()
		self._legacy_link("CRM Deal", deal)
		self._legacy_link("CRM Lead", lead)
		self._message("CRM Lead", unlinked, minutes_ago=1)

		execute()

		self.assertEqual(self._held(), {("CRM Deal", deal)})

	def test_converted_lead_without_messages_moves_to_its_deal(self):
		lead, deal = self._converted_lead()
		self._legacy_link("CRM Deal", self._plain_deal())
		self._legacy_link("CRM Lead", lead)

		execute()

		self.assertEqual(self._held(), {("CRM Deal", deal)})

	def test_open_deal_beats_a_newer_closed_deal(self):
		open_deal, won = self._plain_deal("Ongoing"), self._plain_deal("Won")
		self._touch("CRM Deal", open_deal, minutes_ago=60)
		self._legacy_link("CRM Deal", won)
		self._legacy_link("CRM Deal", open_deal)

		execute()

		self.assertEqual(self._held(), {("CRM Deal", open_deal)})

	def test_newest_open_deal_is_kept(self):
		older, newer = self._plain_deal(), self._plain_deal()
		self._touch("CRM Deal", older, minutes_ago=60)
		self._legacy_link("CRM Deal", newer)
		self._legacy_link("CRM Deal", older)
		self._legacy_link("CRM Lead", self._lead())

		execute()

		self.assertEqual(self._held(), {("CRM Deal", newer)})

	def test_newest_closed_deal_is_kept_over_leads(self):
		lost, won = self._plain_deal("Lost"), self._plain_deal("Won")
		self._touch("CRM Deal", won, minutes_ago=60)
		self._legacy_link("CRM Deal", won)
		self._legacy_link("CRM Deal", lost)
		self._legacy_link("CRM Lead", self._lead())

		execute()

		self.assertEqual(self._held(), {("CRM Deal", lost)})

	def test_newest_lead_is_kept(self):
		older, newer = self._lead(), self._lead()
		self._touch("CRM Lead", older, minutes_ago=60)
		self._legacy_link("CRM Lead", older)
		self._legacy_link("CRM Lead", newer)

		execute()

		self.assertEqual(self._held(), {("CRM Lead", newer)})

	def test_single_converted_lead_moves_to_its_deal(self):
		lead, deal = self._converted_lead()
		self._legacy_link("CRM Lead", lead)

		execute()

		self.assertEqual(self._held(), {("CRM Deal", deal)})

	def test_single_lead_is_untouched(self):
		lead = self._lead()
		self._legacy_link("CRM Lead", lead)
		modified = frappe.db.get_value("WA Profile", self.profile, "modified")

		execute()

		self.assertEqual(self._held(), {("CRM Lead", lead)})
		self.assertEqual(frappe.db.get_value("WA Profile", self.profile, "modified"), modified)

	def test_contact_links_are_kept(self):
		contact = self._contact()
		older, newer = self._lead(), self._lead()
		self._touch("CRM Lead", older, minutes_ago=60)
		self._legacy_link("Contact", contact)
		self._legacy_link("CRM Lead", older)
		self._legacy_link("CRM Lead", newer)

		execute()

		self.assertEqual(self._links(), {("Contact", contact), ("CRM Lead", newer)})

	def test_profile_on_another_apps_account_is_untouched(self):
		self.profile = self._profile(self._account("whatsapp"))
		leads = {("CRM Lead", self._lead()), ("CRM Lead", self._lead())}
		for doctype, name in leads:
			self._legacy_link(doctype, name)

		execute()

		self.assertEqual(self._held(), leads)

	def test_dead_links_are_dropped_and_never_kept(self):
		gone, lead = self._lead(), self._lead()
		self._touch("CRM Lead", lead, minutes_ago=60)
		self._legacy_link("CRM Lead", gone)
		self._legacy_link("CRM Lead", lead)
		self._message("CRM Lead", gone, minutes_ago=1)
		frappe.db.delete("CRM Lead", gone)

		execute()

		self.assertEqual(self._held(), {("CRM Lead", lead)})

	def test_profile_with_only_dead_links_is_untouched(self):
		gone = self._lead()
		self._legacy_link("CRM Lead", gone)
		frappe.db.delete("CRM Lead", gone)

		execute()

		self.assertEqual(self._held(), {("CRM Lead", gone)})

	def test_second_run_changes_nothing(self):
		lead, deal = self._converted_lead()
		self._legacy_link("CRM Lead", lead)
		self._legacy_link("CRM Lead", self._lead())
		execute()
		modified = frappe.db.get_value("WA Profile", self.profile, "modified")

		execute()

		self.assertEqual(self._held(), {("CRM Deal", deal)})
		self.assertEqual(frappe.db.get_value("WA Profile", self.profile, "modified"), modified)

	def test_reply_after_the_patch_goes_to_the_kept_record(self):
		older, newer = self._lead(), self._lead()
		self._touch("CRM Lead", older, minutes_ago=60)
		self._legacy_link("CRM Lead", older)
		self._legacy_link("CRM Lead", newer)
		execute()

		message = self._receive()

		self.assertEqual((message.reference_doctype, message.reference_docname), ("CRM Lead", newer))
