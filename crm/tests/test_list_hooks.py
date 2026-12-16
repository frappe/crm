from unittest.mock import patch

import frappe
from frappe.model.document import get_controller
from frappe.tests import IntegrationTestCase

from crm.api.doc import get_data
from crm.api.lists import get_kanban_view, get_list_view
from crm.api.record.additional_activities import get_call_note_and_task_rows
from crm.fcrm.doctype.crm_call_log import crm_call_log
from crm.fcrm.doctype.crm_call_log.test_crm_call_log import create_test_call_log

# ToDo has no CRM code, so the tests patch the hooks onto its controller
DOCTYPE = "ToDo"


def patch_hook(name, hook):
	return patch.object(get_controller(DOCTYPE), name, staticmethod(hook), create=True)


def record_names(records):
	return {record["name"] for record in records}


class TestListHooks(IntegrationTestCase):
	def setUp(self):
		frappe.set_user("Administrator")
		frappe.db.delete("CRM View Settings", {"dt": DOCTYPE})
		todos = [frappe.get_doc({"doctype": DOCTYPE, "description": f"Row {i}"}).insert() for i in range(3)]
		self.kept = [todos[0].name, todos[1].name]
		self.dropped = todos[2].name

	def tearDown(self):
		frappe.db.rollback()

	def keep_only_kept(self, query):
		return query.where(frappe.qb.DocType(DOCTYPE).name.isin(self.kept))

	def test_get_list_narrows_list_rows_and_total(self):
		with patch_hook("get_list", self.keep_only_kept):
			result = get_list_view(DOCTYPE, filters={})

		self.assertEqual(record_names(result["records"]), set(self.kept))
		self.assertEqual(result["total"], 2)

	def test_get_list_narrows_group_by_rows_and_total(self):
		with patch_hook("get_list", self.keep_only_kept):
			result = get_list_view(DOCTYPE, filters={}, view_type="group_by", group_by_field="status")

		self.assertEqual(record_names(result["records"]), set(self.kept))
		self.assertEqual(result["total"], 2)

	def test_get_list_narrows_kanban_cards_and_counts(self):
		with patch_hook("get_list", self.keep_only_kept):
			result = get_kanban_view(DOCTYPE, filters={}, column_field="status")

		columns = {column["name"]: column for column in result["columns"]}
		self.assertEqual(record_names(columns["Open"]["records"]), set(self.kept))
		self.assertEqual(columns["Open"]["total"], 2)
		self.assertEqual(columns["Closed"]["total"], 0)
		self.assertEqual(result["total"], 2)

	def test_get_list_narrows_saved_order_kanban_column(self):
		kanban_columns = [{"name": "Open", "order": [self.dropped, self.kept[1]], "page_length": 1}]
		with patch_hook("get_list", self.keep_only_kept):
			result = get_kanban_view(
				DOCTYPE, filters={}, column_field="status", kanban_columns=kanban_columns
			)

		self.assertEqual(record_names(result["columns"][0]["records"]), {self.kept[0]})
		self.assertEqual(result["columns"][0]["total"], 2)

	def test_get_list_applies_on_deprecated_get_data(self):
		with patch_hook("get_list", self.keep_only_kept):
			result = get_data(doctype=DOCTYPE, filters={}, order_by="modified desc")

		self.assertEqual(record_names(result["data"]), set(self.kept))
		self.assertEqual(result["total_count"], 2)

	def test_get_list_returning_none_keeps_the_query(self):
		with patch_hook("get_list", lambda query: None):
			result = get_list_view(DOCTYPE, filters={})

		self.assertEqual(result["total"], frappe.db.count(DOCTYPE))

	def test_get_list_must_return_a_query(self):
		with patch_hook("get_list", lambda query: "not a query"):
			with self.assertRaisesRegex(frappe.ValidationError, "must return a QueryBuilder object or None"):
				get_list_view(DOCTYPE, filters={})

	def test_get_list_error_names_the_doctype_and_hook(self):
		def fail(query):
			raise ValueError("no access")

		with patch_hook("get_list", fail):
			with self.assertRaisesRegex(frappe.ValidationError, "Error in ToDo.get_list: no access"):
				get_list_view(DOCTYPE, filters={})

	def test_get_list_is_skipped_before_frappe_16(self):
		with patch_hook("get_list", self.keep_only_kept):
			with patch("crm.api.lists.hooks.is_frappe_version", return_value=False):
				result = get_list_view(DOCTYPE, filters={})

		self.assertEqual(result["total"], frappe.db.count(DOCTYPE))

	def test_additional_list_data_merges_into_list_rows(self):
		def add_label(records):
			return {
				"not-on-page": {"label": "-"},
				**{r["name"]: {"label": f"L-{r['name']}"} for r in records},
			}

		with patch_hook("get_additional_list_data", add_label):
			result = get_list_view(DOCTYPE, filters={}, columns=[{"key": "description", "label": "D"}])

		self.assertTrue(result["records"])
		for record in result["records"]:
			self.assertEqual(record["label"], f"L-{record['name']}")

	def test_additional_list_data_merges_into_kanban_cards(self):
		def add_label(records):
			return {r["name"]: {"label": f"L-{r['name']}"} for r in records}

		with patch_hook("get_additional_list_data", add_label):
			result = get_kanban_view(DOCTYPE, filters={}, column_field="status")

		cards = [card for column in result["columns"] for card in column["records"]]
		self.assertTrue(cards)
		for card in cards:
			self.assertEqual(card["label"], f"L-{card['name']}")

	def test_additional_list_data_cannot_replace_a_key(self):
		def overwrite(records):
			return {r["name"]: {"description": "changed"} for r in records}

		with patch_hook("get_additional_list_data", overwrite):
			with self.assertRaisesRegex(frappe.ValidationError, "cannot set description"):
				get_list_view(DOCTYPE, filters={}, fields=["description"])

	def test_additional_list_data_error_names_the_doctype_and_hook(self):
		def fail(records):
			raise KeyError

		with patch_hook("get_additional_list_data", fail):
			with self.assertRaisesRegex(
				frappe.ValidationError, "Error in ToDo.get_additional_list_data: KeyError"
			):
				get_list_view(DOCTYPE, filters={})


class TestCallLogListData(IntegrationTestCase):
	def setUp(self):
		frappe.set_user("Administrator")

	def tearDown(self):
		frappe.db.rollback()

	def test_list_rows_parse_with_a_controller_hook(self):
		def parse(records):
			return [{**record, "parsed": True} for record in records]

		with patch_hook("parse_list_data", parse):
			result = get_list_view(DOCTYPE, filters={})

		self.assertTrue(all(record["parsed"] for record in result["records"]))

	def test_call_log_rows_name_the_other_party_and_the_reference(self):
		lead = frappe.get_doc(
			{"doctype": "CRM Lead", "first_name": "Row Lead", "lead_owner": "Administrator"}
		).insert()
		linked = create_test_call_log(type="Outgoing", caller="Administrator", duration=65)
		linked.link_with_reference_doc("CRM Lead", lead.name)
		linked.save()
		unknown = create_test_call_log(type="Incoming", from_number="+15550000999")

		# the Call Logs list.js fetches telephony_medium
		result = get_list_view(
			"CRM Call Log",
			filters={"name": ("in", [linked.name, unknown.name])},
			fields=["telephony_medium"],
		)

		rows = {record["name"]: record for record in result["records"]}
		self.assertEqual(rows[linked.name]["_reference"], {"doctype": "CRM Lead", "name": lead.name})
		self.assertIsNone(rows[unknown.name]["_reference"])
		self.assertIsNone(rows[unknown.name]["_contact"])
		self.assertEqual(rows[unknown.name]["telephony_medium"], "Manual")
		self.assertNotIn("_caller", rows[linked.name])

	def test_call_log_rows_count_the_notes_and_tasks_their_summary_lists(self):
		note = frappe.get_doc({"doctype": "FCRM Note", "title": "Row note"}).insert()
		other = frappe.get_doc({"doctype": "FCRM Note", "title": "Other note"}).insert()
		linked = create_test_call_log(note=note.name)
		for doctype, name in [("FCRM Note", note.name), ("FCRM Note", other.name)]:
			linked.link_with_reference_doc(doctype, name)
		with patch.object(crm_call_log, "LINKED_LIMIT", 2):
			for i in range(3):
				task = frappe.get_doc({"doctype": "CRM Task", "title": f"Row task {i}"}).insert()
				linked.link_with_reference_doc("CRM Task", task.name)
			linked.save()
			bare = create_test_call_log()

			result = get_list_view(
				"CRM Call Log",
				filters={"name": ("in", [linked.name, bare.name])},
				columns=[{"key": "status", "label": "Status", "type": "Select"}],
			)

		rows = {record["name"]: record for record in result["records"]}
		# the note field and its link are one note; three tasks are capped at the limit
		self.assertEqual((rows[linked.name]["_note_count"], rows[linked.name]["_task_count"]), (2, 2))
		self.assertEqual((rows[bare.name]["_note_count"], rows[bare.name]["_task_count"]), (0, 0))

	def test_timeline_call_rows_have_the_list_rows_summary_shape(self):
		lead = frappe.get_doc(
			{"doctype": "CRM Lead", "first_name": "Timeline Lead", "lead_owner": "Administrator"}
		).insert()
		note = frappe.get_doc({"doctype": "FCRM Note", "title": "Call note"}).insert()
		call = create_test_call_log(note=note.name, reference_doctype="CRM Lead", reference_docname=lead.name)
		call.link_with_reference_doc("FCRM Note", note.name)
		tasks = [
			frappe.get_doc({"doctype": "CRM Task", "title": f"Call task {i}"}).insert() for i in range(2)
		]
		for task in tasks:
			call.link_with_reference_doc("CRM Task", task.name)
		call.save()

		rows = get_call_note_and_task_rows(lead)

		timeline_call = next(row["data"] for row in rows if row["type"] == "call")
		list_call = get_list_view("CRM Call Log", filters={"name": call.name})["records"][0]
		shape = ("_reference", "_note_count", "_task_count")
		self.assertEqual([timeline_call[key] for key in shape], [list_call[key] for key in shape])
		self.assertEqual((timeline_call["_note_count"], timeline_call["_task_count"]), (1, 2))
		# the call's note and tasks still show as the lead's own rows
		self.assertEqual(
			{row["key"] for row in rows if row["type"] != "call"},
			{f"note:{note.name}", *(f"task:{task.name}" for task in tasks)},
		)

	def test_default_columns_have_no_width(self):
		# a column reset drops the width, so the column takes its share of the list again
		frappe.db.delete("CRM View Settings", {"dt": "CRM Call Log", "user": "Administrator"})
		result = get_list_view("CRM Call Log", filters={"name": "none"})

		self.assertNotIn("default_column_widths", result)
		self.assertEqual({column["width"] for column in result["columns"]}, {None})

	def test_call_log_rows_read_the_reference_when_the_view_leaves_it_out(self):
		lead = frappe.get_doc(
			{"doctype": "CRM Lead", "first_name": "Ref Lead", "lead_owner": "Administrator"}
		).insert()
		call = create_test_call_log(reference_doctype="CRM Lead", reference_docname=lead.name)

		result = get_list_view(
			"CRM Call Log",
			filters={"name": call.name},
			columns=[{"key": "status", "label": "Status", "type": "Select"}],
		)

		record = result["records"][0]
		self.assertEqual(record["_reference"], {"doctype": "CRM Lead", "name": lead.name})
		self.assertEqual(record["_contact"]["full_name"], "Ref Lead")
