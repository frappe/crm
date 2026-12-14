from unittest.mock import patch

import frappe
from frappe.desk.doctype.todo.todo import ToDo
from frappe.tests import IntegrationTestCase

from crm.api import record
from crm.api.record.timeline import get_timeline_config

HIDE_COMMENTS = {"hide": ["comment"]}
HIDE_FIELDS = {"hide_fields": ["description"]}


class TestTimelineConfig(IntegrationTestCase):
	"""crm.api.record.get_activities leaves out what the doctype's timeline config hides."""

	@patch.object(ToDo, "timeline_config", HIDE_COMMENTS, create=True)
	def test_the_controllers_config_hides_a_row_type(self):
		todo = create_todo()
		todo.add_comment("Comment", "Spoke to them")

		rows = record.get_activities("ToDo", todo.name)["activities"]

		self.assertNotIn("comment", {row["type"] for row in rows})
		self.assertIn("creation", {row["key"] for row in rows})

	@patch.object(ToDo, "timeline_config", HIDE_COMMENTS, create=True)
	def test_visible_types_override_the_config(self):
		todo = create_todo()
		todo.add_comment("Comment", "Spoke to them")

		rows = record.get_activities("ToDo", todo.name, visible_types=["comment"])["activities"]

		self.assertEqual({row["type"] for row in rows}, {"comment"})

	def test_a_hook_gives_the_config_of_a_doctype_without_one(self):
		todo = create_todo()
		todo.add_comment("Comment", "Spoke to them")

		with timeline_config_hook({"ToDo": ["crm.tests.test_timeline_config.HIDE_COMMENTS"]}):
			self.assertEqual(get_timeline_config("ToDo"), HIDE_COMMENTS)
			rows = record.get_activities("ToDo", todo.name)["activities"]

		self.assertNotIn("comment", {row["type"] for row in rows})

	@patch.object(ToDo, "timeline_config", HIDE_FIELDS, create=True)
	def test_the_controllers_config_wins_over_the_hook(self):
		with timeline_config_hook({"ToDo": ["crm.tests.test_timeline_config.HIDE_COMMENTS"]}):
			self.assertEqual(get_timeline_config("ToDo"), HIDE_FIELDS)

	def test_without_a_config_nothing_is_hidden(self):
		self.assertEqual(get_timeline_config("ToDo"), {})

	def test_a_lead_hides_views_and_sla_field_changes(self):
		lead = frappe.get_doc(
			doctype="CRM Lead", first_name="Config", last_name=frappe.generate_hash(length=6)
		)
		lead.insert()
		frappe.get_doc(doctype="View Log", reference_doctype="CRM Lead", reference_name=lead.name).insert()
		lead.update({"converted": 1, "sla_status": "Failed", "job_title": "Buyer"})
		lead.save(ignore_version=False)

		rows = record.get_activities("CRM Lead", lead.name)["activities"]

		changed = {row["data"].get("fieldname") for row in rows if row["type"] == "version"}
		self.assertIn("job_title", changed)
		self.assertFalse({"converted", "sla_status"} & changed)
		self.assertNotIn("view", {row["data"].get("subtype") for row in rows})


def create_todo():
	return frappe.get_doc(doctype="ToDo", description="Call back").insert()


def timeline_config_hook(paths: dict):
	"""Frappe's hooks, with `crm_timeline_config` set to `paths`."""
	get_hooks = frappe.get_hooks

	def hooks(hook=None, *args, **kwargs):
		if hook == "crm_timeline_config":
			return paths
		return get_hooks(hook, *args, **kwargs)

	return patch("frappe.get_hooks", hooks)
