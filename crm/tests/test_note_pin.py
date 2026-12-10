import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import get_datetime

from crm.fcrm.doctype.fcrm_note import fcrm_note
from crm.tests.test_record_api import AgentApiRules


class TestNotePin(IntegrationTestCase):
	def tearDown(self):
		frappe.db.rollback()

	def test_set_pinned_pins_without_changing_modified(self):
		note = frappe.get_doc({"doctype": "FCRM Note", "title": "Pin me"}).insert()

		fcrm_note.set_pinned(note.name, True)

		pinned = frappe.db.get_value(
			"FCRM Note", note.name, ["pinned", "pinned_by", "modified"], as_dict=True
		)
		self.assertEqual((pinned.pinned, pinned.pinned_by), (1, frappe.session.user))
		self.assertEqual(pinned.modified, get_datetime(note.modified))

		fcrm_note.set_pinned(note.name, False)
		self.assertEqual(frappe.db.get_value("FCRM Note", note.name, "pinned"), 0)


class TestNoteApiRules(AgentApiRules, IntegrationTestCase):
	api_module = fcrm_note
	methods = frozenset({"set_pinned"})
