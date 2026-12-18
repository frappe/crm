# Copyright (c) 2023, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from crm.fcrm.doctype.crm_form_script.crm_form_script import get_form_script
from crm.page_scripts.test_checker import require_node

CLASS_SCRIPT = "class CRMDeal {\n  onRender() {}\n}"
SETUP_LIST = "function setupList() {\n  return { actions: [] }\n}"
KANBAN_SCRIPT = "export default { counts: ['notes'] }"


def setUpModule():
	require_node()


def insert_row(name: str, view: str, script: str, **values):
	row = {"doctype": "CRM Form Script", "name": name, "dt": "CRM Deal", "view": view, "script": script}
	return frappe.get_doc({**row, "enabled": 1, **values}).insert()


class TestCRMFormScript(IntegrationTestCase):
	def setUp(self):
		frappe.db.delete("CRM Form Script", {"dt": "CRM Deal"})

	def test_view_takes_form_list_and_kanban(self):
		options = frappe.get_meta("CRM Form Script").get_field("view").options.split("\n")
		self.assertEqual(options, ["Form", "List", "Kanban"])

	def test_a_kanban_row_is_a_page_script(self):
		for name, script in (("Kanban class", CLASS_SCRIPT), ("Kanban setupList", SETUP_LIST)):
			with self.assertRaises(frappe.ValidationError) as raised:
				insert_row(name, "Kanban", script)
			self.assertIn("must be a page script", str(raised.exception))
		row = insert_row("Kanban page script", "Kanban", KANBAN_SCRIPT)
		self.assertEqual(row.summary, "Shows counts notes.")

	def test_a_kanban_row_cannot_become_a_class(self):
		row = insert_row("Kanban turned class", "Kanban", KANBAN_SCRIPT)
		row.script = CLASS_SCRIPT
		self.assertRaises(frappe.ValidationError, row.save)

	def test_a_list_row_still_takes_old_scripts(self):
		for name, script in (("List class", CLASS_SCRIPT), ("List setupList", SETUP_LIST)):
			self.assertIsNone(insert_row(name, "List", script).summary)

	def test_a_system_write_saves_an_old_kanban_row(self):
		with patch.dict(frappe.local.flags, {"in_migrate": True}):
			row = insert_row("Synced Kanban class", "Kanban", CLASS_SCRIPT)
		self.assertIsNone(row.summary)
		row.enabled = 0
		row.save()

	def test_a_saved_or_deleted_row_tells_open_tabs(self):
		with patch("frappe.publish_realtime") as publish:
			row = insert_row("Told on save", "Kanban", KANBAN_SCRIPT)
			row.delete()
		sent = [call for call in publish.call_args_list if call.args[0] == "crm_form_script_updated"]
		self.assertEqual([call.args[1] for call in sent], [{"dt": "CRM Deal", "view": "Kanban"}] * 2)
		self.assertTrue(all(call.kwargs["after_commit"] for call in sent))

	def test_rows_come_by_priority_then_oldest_first(self):
		scripts = [f"function setupList() {{ return {{ actions: [{{ label: '{n}' }}] }} }}" for n in "ABC"]
		for name, script, priority, day in (
			("High", scripts[0], 1, 1),
			("Newer", scripts[1], 0, 3),
			("Older", scripts[2], 0, 2),
		):
			insert_row(name, "List", script, priority=priority).db_set("creation", f"2026-12-0{day} 10:00:00")
		self.assertEqual(get_form_script("CRM Deal", "List"), [scripts[2], scripts[1], scripts[0]])
