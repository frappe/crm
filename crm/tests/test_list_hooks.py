from unittest.mock import patch

import frappe
from frappe.model.document import get_controller
from frappe.tests import IntegrationTestCase

from crm.api.doc import get_data
from crm.api.list_view import get_kanban_view, get_list_view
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
			with patch("crm.api.list_hooks.is_frappe_version", return_value=False):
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


class TestCallLogParseListData(IntegrationTestCase):
	def setUp(self):
		frappe.set_user("Administrator")

	def tearDown(self):
		frappe.db.rollback()

	def test_list_rows_keep_parse_list_data(self):
		call = create_test_call_log(type="Outgoing", caller="Administrator", duration=65)

		result = get_list_view("CRM Call Log", filters={"name": call.name})

		record = result["records"][0]
		self.assertEqual(record["activity_type"], "outgoing_call")
		self.assertIn("_duration", record)
		self.assertIn("_caller", record)
