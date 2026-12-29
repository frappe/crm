import frappe

from crm.api.additional_activities import get_call_note_and_task_rows
from crm.fcrm.doctype.fcrm_note.fcrm_note import set_pinned
from crm.tests import CRMTestCase


class TestNotePin(CRMTestCase):
	def test_lead_timeline_has_a_row_per_pin_and_unpin(self):
		lead = frappe.get_doc(
			{"doctype": "CRM Lead", "first_name": "Pin Lead", "lead_owner": "Administrator"}
		).insert()
		note = frappe.get_doc(
			{
				"doctype": "FCRM Note",
				"title": "Budget call",
				"reference_doctype": "CRM Lead",
				"reference_docname": lead.name,
			}
		).insert()
		other = frappe.get_doc({"doctype": "FCRM Note", "title": "Not this lead's"}).insert()

		set_pinned(note.name, True)
		set_pinned(note.name, False)
		set_pinned(other.name, True)

		rows = [row for row in get_call_note_and_task_rows(lead) if row["type"] == "note_pin"]
		self.assertEqual(
			sorted((row["data"]["name"], row["data"]["title"], row["data"]["pinned"]) for row in rows),
			[(note.name, "Budget call", False), (note.name, "Budget call", True)],
		)
		self.assertTrue(all(row["key"].startswith("note_pin:") and row["author"] for row in rows))
