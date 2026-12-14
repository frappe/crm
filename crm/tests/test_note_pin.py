import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import get_datetime

from crm.api import activity
from crm.api.record.additional_activities import get_call_note_and_task_rows
from crm.fcrm.doctype.fcrm_note import fcrm_note
from crm.tests.test_record_api import DeprecatedPathRules


class TestNotePin(IntegrationTestCase):
	def tearDown(self):
		frappe.db.rollback()

	def test_pin_note_pins_without_changing_modified(self):
		note = frappe.get_doc({"doctype": "FCRM Note", "title": "Pin me"}).insert()

		activity.pin_note(note.name, True)

		pinned = frappe.db.get_value(
			"FCRM Note", note.name, ["pinned", "pinned_by", "modified"], as_dict=True
		)
		self.assertEqual((pinned.pinned, pinned.pinned_by), (1, frappe.session.user))
		self.assertEqual(pinned.modified, get_datetime(note.modified))

		activity.pin_note(note.name, False)
		self.assertEqual(frappe.db.get_value("FCRM Note", note.name, "pinned"), 0)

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

		activity.pin_note(note.name, True)
		activity.pin_note(note.name, False)
		activity.pin_note(other.name, True)

		rows = [row for row in get_call_note_and_task_rows(lead) if row["type"] == "note_pin"]
		self.assertEqual(
			sorted((row["data"]["name"], row["data"]["title"], row["data"]["pinned"]) for row in rows),
			[(note.name, "Budget call", False), (note.name, "Budget call", True)],
		)
		self.assertTrue(all(row["key"].startswith("note_pin:") and row["author"] for row in rows))

	def test_old_path_still_pins(self):
		note = frappe.get_doc({"doctype": "FCRM Note", "title": "Pin me too"}).insert()
		fcrm_note.set_pinned(note.name, True)
		self.assertEqual(frappe.db.get_value("FCRM Note", note.name, "pinned"), 1)


class TestNoteDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = fcrm_note
	moved = frozenset({"set_pinned"})
