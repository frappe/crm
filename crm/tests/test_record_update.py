import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import add_to_date

from crm.api import record
from crm.fcrm.doctype.crm_deal.test_crm_deal import create_test_deal
from crm.utils import update_modified_background

OTHER_USER = "crm.user1@example.com"


class TestUpdateRecord(IntegrationTestCase):
	"""crm.api.record.update_record refuses a save when a field it changes was saved since read."""

	def test_fresh_save_is_accepted_and_returns_the_new_modified(self):
		todo = create_todo()

		modified = record.update_record(
			"ToDo", todo.name, {"description": "Mine"}, {"description": todo.description}
		)

		self.assertEqual(frappe.db.get_value("ToDo", todo.name, "description"), "Mine")
		self.assertEqual(str(frappe.db.get_value("ToDo", todo.name, "modified")), str(modified))
		record.update_record("ToDo", todo.name, {"description": "Mine again"}, {"description": "Mine"})
		self.assertEqual(frappe.db.get_value("ToDo", todo.name, "description"), "Mine again")

	def test_save_over_a_field_changed_since_read_is_refused(self):
		todo = create_todo()
		frappe.db.set_value(
			"ToDo", todo.name, "description", "Theirs", modified=add_to_date(todo.modified, seconds=1)
		)

		with self.assertRaises(frappe.TimestampMismatchError):
			record.update_record(
				"ToDo", todo.name, {"description": "Mine"}, {"description": todo.description}
			)
		self.assertEqual(frappe.db.get_value("ToDo", todo.name, "description"), "Theirs")

	def test_changes_to_other_fields_keep_both(self):
		todo = create_todo()
		frappe.db.set_value(
			"ToDo", todo.name, "priority", "High", modified=add_to_date(todo.modified, seconds=1)
		)

		record.update_record("ToDo", todo.name, {"description": "Mine"}, {"description": todo.description})

		saved = frappe.db.get_value("ToDo", todo.name, ["description", "priority"], as_dict=True)
		self.assertEqual((saved.description, saved.priority), ("Mine", "High"))

	def test_a_new_comment_does_not_refuse_the_next_save(self):
		deal = create_test_deal()
		frappe.db.set_single_value("FCRM Settings", "update_timestamp_on_new_communication", 1)
		frappe.db.set_value("CRM Deal", deal.name, "modified", add_to_date(deal.modified, seconds=-5))
		read = frappe.get_doc("CRM Deal", deal.name)
		# what adding a comment queues: it moves `modified` and changes no field
		update_modified_background("CRM Deal", deal.name)
		self.assertNotEqual(frappe.db.get_value("CRM Deal", deal.name, "modified"), read.modified)

		record.update_record("CRM Deal", deal.name, {"status": "Negotiation"}, {"status": read.status})

		self.assertEqual(frappe.db.get_value("CRM Deal", deal.name, "status"), "Negotiation")

	def test_rows_compare_by_their_own_values(self):
		deal = create_test_deal(products=[{"product_name": "Widget", "qty": 1, "rate": 100}])
		read = frappe.parse_json(frappe.as_json(frappe.get_doc("CRM Deal", deal.name).as_dict()))
		# a save of the parent stamps every row again
		frappe.get_doc("CRM Deal", deal.name).save()

		rows = [{**read["products"][0], "qty": 2}]
		record.update_record("CRM Deal", deal.name, {"products": rows}, {"products": read["products"]})
		self.assertEqual(frappe.db.get_value("CRM Products", {"parent": deal.name}, "qty"), 2)

		with self.assertRaises(frappe.TimestampMismatchError):
			record.update_record(
				"CRM Deal", deal.name, {"products": [{**rows[0], "qty": 3}]}, {"products": read["products"]}
			)

	def test_values_read_as_json_match_the_saved_ones(self):
		todo = create_todo(date="2026-12-08")
		read = frappe.parse_json(frappe.as_json(frappe.get_doc("ToDo", todo.name).as_dict()))

		values = {"description": "Mine", "date": "2026-12-09", "assigned_by": OTHER_USER}
		record.update_record("ToDo", todo.name, values, {field: read.get(field) for field in values})

		self.assertEqual(frappe.db.get_value("ToDo", todo.name, "assigned_by"), OTHER_USER)

	def test_each_changed_field_needs_its_read_value(self):
		todo = create_todo()

		with self.assertRaises(frappe.ValidationError):
			record.update_record(
				"ToDo", todo.name, {"description": "Mine", "priority": "High"}, {"description": ""}
			)
		self.assertEqual(frappe.db.get_value("ToDo", todo.name, "description"), "Record update test")

	def test_only_writable_fields_are_accepted(self):
		todo = create_todo()
		todos = frappe.db.count("ToDo")

		# standard, internal, read-only and unknown keys
		for values in ({"owner": OTHER_USER}, {"__islocal": 1}, {"assignment_rule": "x"}, {"nope": 1}):
			values = {"description": "Mine", **values}
			with self.subTest(values=values), self.assertRaises(frappe.ValidationError):
				record.update_record("ToDo", todo.name, values, dict.fromkeys(values))
		self.assertEqual(frappe.db.get_value("ToDo", todo.name, "description"), "Record update test")
		self.assertEqual(frappe.db.count("ToDo"), todos)

	def test_refuses_a_record_the_user_cannot_write(self):
		todo = create_todo()

		with self.set_user(OTHER_USER), self.assertRaises(frappe.PermissionError):
			record.update_record(
				"ToDo", todo.name, {"description": "Mine"}, {"description": todo.description}
			)

	def test_refusal_does_not_tell_the_saved_value(self):
		todo = create_todo()

		# a wrong guess gets the same answer as a right one
		with self.set_user(OTHER_USER), self.assertRaises(frappe.PermissionError):
			record.update_record("ToDo", todo.name, {"description": "Mine"}, {"description": "A guess"})


def create_todo(**values):
	return frappe.get_doc(doctype="ToDo", description="Record update test", **values).insert()
