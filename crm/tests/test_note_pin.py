import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import get_datetime

from crm.api import activity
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

	def test_old_path_still_pins(self):
		note = frappe.get_doc({"doctype": "FCRM Note", "title": "Pin me too"}).insert()
		fcrm_note.set_pinned(note.name, True)
		self.assertEqual(frappe.db.get_value("FCRM Note", note.name, "pinned"), 1)


class TestNoteDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = fcrm_note
	moved = frozenset({"set_pinned"})
