import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import add_to_date, now_datetime


def new_event(*emails):
	start = add_to_date(now_datetime(), days=1)
	return frappe.get_doc(
		{
			"doctype": "Event",
			"subject": "Attendee test",
			"event_type": "Public",
			"starts_on": start,
			"ends_on": add_to_date(start, hours=1),
			"event_participants": [
				{"email": email, "reference_doctype": "Contact", "reference_docname": ""} for email in emails
			],
		}
	).insert()


def contact_of(email):
	return frappe.db.get_value("Contact Email", {"email_id": email, "parenttype": "Contact"}, "parent")


class TestEventParticipants(IntegrationTestCase):
	def setUp(self):
		frappe.set_user("Administrator")

	def test_typed_email_links_existing_contact(self):
		contact = frappe.get_doc(
			{
				"doctype": "Contact",
				"first_name": "Known",
				"email_ids": [{"email_id": "known-attendee@example.com", "is_primary": 1}],
			}
		).insert()
		event = new_event("known-attendee@example.com")
		row = event.event_participants[0]
		self.assertEqual((row.reference_doctype, row.reference_docname), ("Contact", contact.name))

	def test_typed_email_without_contact_gets_one(self):
		self.assertFalse(contact_of("new-attendee@example.com"))
		event = new_event("new-attendee@example.com")
		row = event.event_participants[0]
		self.assertEqual(row.reference_doctype, "Contact")
		self.assertEqual(row.reference_docname, contact_of("new-attendee@example.com"))

	def test_event_with_typed_attendee_can_be_deleted(self):
		event = new_event("deletable-attendee@example.com")
		frappe.delete_doc("Event", event.name)
		self.assertFalse(frappe.db.exists("Event", event.name))
