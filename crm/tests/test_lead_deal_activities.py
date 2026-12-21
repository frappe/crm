from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from crm.api import record
from crm.api.record import additional_activities

# no role at all: reads only the records shared with them
SHARED_ONLY_USER = "timeline.shared@example.com"


class TestLeadDealActivities(IntegrationTestCase):
	"""CRM Lead and CRM Deal add calls, notes and tasks to crm.api.record.get_activities; a deal adds its lead's rows."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		if not frappe.db.exists("User", SHARED_ONLY_USER):
			frappe.get_doc(doctype="User", email=SHARED_ONLY_USER, first_name="Shared").insert(
				ignore_permissions=True
			)

	def test_a_lead_shows_its_calls_notes_and_tasks(self):
		lead = create_lead()
		referenced = create_call(reference=lead)
		linked = create_call(link=lead)
		note = add_reference("FCRM Note", lead)
		task = add_reference("CRM Task", lead)

		rows = get_rows("CRM Lead", lead.name)

		self.assertEqual(
			{key for key in rows if key.split(":")[0] in ("call", "note", "task")},
			{
				f"call:{referenced.name}",
				f"call:{linked.name}",
				f"note:{note.name}",
				f"task:{task.name}",
			},
		)
		call = rows[f"call:{referenced.name}"]
		self.assertEqual(call["type"], "call")
		self.assertEqual(call["data"]["activity_type"], "outgoing_call")
		self.assertEqual(call["data"]["_receiver"]["label"], lead.lead_name)
		self.assertEqual(call["author"], rows["creation"]["author"])

	def test_a_call_pointing_at_and_linked_to_the_lead_shows_once(self):
		lead = create_lead()
		call = create_call(reference=lead, link=lead)

		keys = list(get_rows("CRM Lead", lead.name))

		self.assertEqual(keys.count(f"call:{call.name}"), 1)

	def test_notes_and_tasks_added_on_a_call_show_with_the_calls_record(self):
		lead = create_lead()
		call_note = create_note()
		linked_note = create_note()
		task = frappe.get_doc(doctype="CRM Task", title="Send the quote").insert()
		create_call(reference=lead, note=call_note.name, links=[linked_note, task])

		rows = get_rows("CRM Lead", lead.name)

		self.assertIn(f"note:{call_note.name}", rows)
		self.assertIn(f"note:{linked_note.name}", rows)
		self.assertEqual(rows[f"task:{task.name}"]["data"]["title"], "Send the quote")

	def test_a_calls_note_is_its_note_field_else_the_first_note_linked(self):
		lead = create_lead()
		call_note = create_note()
		linked_note = create_note()
		with_field = create_call(reference=lead, note=call_note.name, links=[linked_note])
		linked_only = create_call(reference=lead, links=[linked_note])
		no_note = create_call(reference=lead)

		rows = get_rows("CRM Lead", lead.name)

		self.assertEqual(rows[f"call:{with_field.name}"]["data"]["note"], call_note.name)
		self.assertEqual(rows[f"call:{linked_only.name}"]["data"]["note"], linked_note.name)
		self.assertIsNone(rows[f"call:{no_note.name}"]["data"]["note"])

	def test_a_calls_note_skips_a_note_the_user_cannot_read(self):
		lead = create_lead()
		hidden_note = create_note()
		linked_note = create_note()
		call = create_call(reference=lead, note=hidden_note.name, links=[linked_note])
		get_note_rows = additional_activities.get_note_rows

		def get_readable_note_rows(doc, names=()):
			return [row for row in get_note_rows(doc, names) if row["data"].name != hidden_note.name]

		with patch.object(additional_activities, "get_note_rows", get_readable_note_rows):
			rows = get_rows("CRM Lead", lead.name)

		self.assertEqual(rows[f"call:{call.name}"]["data"]["note"], linked_note.name)

	def test_a_task_on_the_deal_and_on_its_call_shows_once(self):
		deal = create_deal(create_lead())
		task = add_reference("CRM Task", deal)
		create_call(reference=deal, links=[task])

		keys = [row["key"] for row in record.get_activities("CRM Deal", deal.name)["activities"]]

		self.assertEqual(keys.count(f"task:{task.name}"), 1)

	def test_leaves_out_calls_of_another_doctype_with_the_same_name(self):
		lead = create_lead()
		call = create_call(reference=lead)
		frappe.db.set_value("CRM Call Log", call.name, "reference_doctype", "CRM Deal")

		self.assertNotIn(f"call:{call.name}", get_rows("CRM Lead", lead.name))

	def test_a_deal_shows_its_leads_rows_tagged_from_the_lead(self):
		lead = create_lead()
		lead.add_comment("Comment", "Asked for a demo")
		lead_call = create_call(reference=lead)
		deal = create_deal(lead)
		deal_note = add_reference("FCRM Note", deal)

		rows = get_rows("CRM Deal", deal.name)

		prefix = f"CRM Lead:{lead.name}:"
		from_lead = {key: row for key, row in rows.items() if key.startswith(prefix)}
		self.assertIn(f"{prefix}creation", from_lead)
		self.assertIn(f"{prefix}call:{lead_call.name}", from_lead)
		self.assertIn("comment", {row["type"] for row in from_lead.values()})
		self.assertEqual(
			{tuple(row["from_record"].values()) for row in from_lead.values()}, {("CRM Lead", lead.name)}
		)
		self.assertNotIn("from_record", rows[f"note:{deal_note.name}"])
		self.assertIn("creation", rows)

	def test_a_deal_leaves_out_its_leads_last_edit_and_views(self):
		lead = create_lead()
		deal = create_deal(lead)

		from_lead = [row for row in get_rows("CRM Deal", deal.name).values() if row.get("from_record")]

		self.assertFalse({"edited", "view"} & {row["data"].get("subtype") for row in from_lead})

	def test_a_call_on_both_the_lead_and_the_deal_shows_once_as_the_deals(self):
		lead = create_lead()
		deal = create_deal(lead)
		call = create_call(reference=lead, link=deal)

		keys = list(get_rows("CRM Deal", deal.name))

		self.assertIn(f"call:{call.name}", keys)
		self.assertNotIn(f"CRM Lead:{lead.name}:call:{call.name}", keys)

	def test_without_read_on_call_logs_notes_and_tasks_there_are_no_such_rows(self):
		lead = create_lead()
		create_call(reference=lead)
		add_reference("FCRM Note", lead)
		add_reference("CRM Task", lead)
		deal = create_deal(lead)
		create_call(reference=deal)
		share(lead, deal)

		with self.set_user(SHARED_ONLY_USER):
			rows = get_rows("CRM Deal", deal.name)

		self.assertFalse({"call", "note", "task"} & {row["type"] for row in rows.values()})
		self.assertIn(f"CRM Lead:{lead.name}:creation", rows)

	def test_without_read_on_the_lead_a_deal_shows_none_of_its_rows(self):
		lead = create_lead()
		deal = create_deal(lead)
		share(deal)

		with self.set_user(SHARED_ONLY_USER):
			rows = get_rows("CRM Deal", deal.name)

		self.assertIn("creation", rows)
		self.assertFalse([row for row in rows.values() if row.get("from_record")])

	def test_visible_types_filter_the_leads_rows_too(self):
		lead = create_lead()
		lead.add_comment("Comment", "Asked for a demo")
		create_call(reference=lead)
		deal = create_deal(lead)

		rows = record.get_activities("CRM Deal", deal.name, visible_types=["comment"])["activities"]

		self.assertEqual({row["type"] for row in rows}, {"comment"})
		self.assertTrue(all(row.get("from_record") for row in rows))


def get_rows(doctype, name) -> dict[str, dict]:
	return {row["key"]: row for row in record.get_activities(doctype, name)["activities"]}


def create_lead():
	return frappe.get_doc(
		doctype="CRM Lead", first_name="Timeline", last_name=frappe.generate_hash(length=6)
	).insert()


def create_deal(lead):
	return frappe.get_doc(doctype="CRM Deal", lead=lead.name).insert()


def create_note():
	return frappe.get_doc(doctype="FCRM Note", title="Call note").insert()


def create_call(reference=None, link=None, note=None, links=()):
	call = frappe.get_doc(
		doctype="CRM Call Log",
		type="Outgoing",
		status="Completed",
		caller=frappe.session.user,
		**{"from": "+910000000000"},
		to="+911234567890",
		reference_doctype=reference and reference.doctype,
		reference_docname=reference and reference.name,
		note=note,
	)
	for doc in [link, *links] if link else links:
		call.append("links", {"link_doctype": doc.doctype, "link_name": doc.name})
	return call.insert()


def add_reference(doctype, doc):
	return frappe.get_doc(
		doctype=doctype,
		title=f"{doctype} on {doc.name}",
		reference_doctype=doc.doctype,
		reference_docname=doc.name,
	).insert()


def share(*docs):
	for doc in docs:
		frappe.share.add_docshare(
			doc.doctype, doc.name, SHARED_ONLY_USER, flags={"ignore_share_permission": True}
		)
