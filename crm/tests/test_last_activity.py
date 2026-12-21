import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import add_days, get_datetime, nowdate

from crm.api.record import get_last_activity
from crm.tests import load_crm_user_test_records
from crm.tests.test_search_sqlite import OTHER_SALES_USER, SALES_USER


def days_ago(days):
	return get_datetime(add_days(nowdate(), -days))


def backdate(doctype, name, days):
	frappe.db.set_value(doctype, name, "creation", days_ago(days), update_modified=False)


class TestGetLastActivity(IntegrationTestCase):
	"""get_last_activity: the newest timeline row of each lead or deal, in one batch."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		load_crm_user_test_records()

	def lead(self, owner=SALES_USER):
		doc = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Idlewick", "lead_owner": owner})
		name = doc.insert(ignore_permissions=True).name
		frappe.db.delete("Version", {"ref_doctype": "CRM Lead", "docname": name})
		backdate("CRM Lead", name, 60)
		return name

	def last(self, name, doctype="CRM Lead"):
		[row] = get_last_activity(doctype, [name])
		return row["type"], row["last_activity"]

	def add(self, doctype, lead, days, **values):
		doc = frappe.get_doc(
			{"doctype": doctype, "reference_doctype": "CRM Lead", "reference_docname": lead, **values}
		)
		doc.insert(ignore_permissions=True)
		backdate(doctype, doc.name, days)
		return doc

	def test_a_record_with_no_activity_shows_its_creation(self):
		lead = self.lead()
		self.assertEqual(self.last(lead), ("log", days_ago(60)))

	def test_each_source_counts_with_its_timeline_type(self):
		sources = {
			"note": lambda lead: self.add("FCRM Note", lead, 5, title="Called back"),
			"task": lambda lead: self.add("CRM Task", lead, 5, title="Send quote"),
			"call": lambda lead: self.add(
				"CRM Call Log", lead, 5, type="Outgoing", status="Completed", **{"from": "1", "to": "2"}
			),
			"comment": lambda lead: self.comment(lead, "Comment", 5),
			"attachment_log": lambda lead: self.comment(lead, "Attachment", 5),
			"email": lambda lead: self.email(lead, 5),
			"version": lambda lead: self.version(lead, 5),
		}
		for row_type, add in sources.items():
			with self.subTest(row_type=row_type):
				lead = self.lead()
				add(lead)
				self.assertEqual(self.last(lead), (row_type, days_ago(5)))

	def test_a_call_linked_through_its_links_table_counts(self):
		lead = self.lead()
		call = frappe.get_doc(
			{
				"doctype": "CRM Call Log",
				"type": "Incoming",
				"status": "Completed",
				"from": "1",
				"to": "2",
				"links": [{"link_doctype": "CRM Lead", "link_name": lead}],
			}
		).insert(ignore_permissions=True)
		backdate("CRM Call Log", call.name, 3)
		self.assertEqual(self.last(lead), ("call", days_ago(3)))

	def test_a_whatsapp_message_counts_where_the_app_is_installed(self):
		if not frappe.db.exists("DocType", "WA Message"):
			self.skipTest("WhatsApp app not installed")
		lead = self.lead()
		message = frappe.get_doc(
			{
				"doctype": "WA Message",
				"type": "Incoming",
				"message": "Any update?",
				"reference_doctype": "CRM Lead",
				"reference_docname": lead,
			}
		)
		message.flags.ignore_mandatory = True
		message.db_insert()
		backdate("WA Message", message.name, 4)
		self.assertEqual(self.last(lead), ("whatsapp", days_ago(4)))

	def test_a_whatsapp_reaction_is_not_activity(self):
		if not frappe.db.table_exists("WA Message") or not frappe.get_meta("WA Message").has_field(
			"reaction"
		):
			self.skipTest("WhatsApp app without reactions")
		lead = self.lead()
		self.whatsapp(lead, 5)
		self.whatsapp(lead, 3, reaction="👍")
		self.whatsapp(lead, 2, reaction="")  # a removed reaction
		self.assertEqual(self.last(lead), ("whatsapp", days_ago(5)))

	def test_the_newest_source_wins_and_rows_are_stalest_first(self):
		busy, quiet, idle = self.lead(), self.lead(), self.lead()
		self.add("FCRM Note", busy, 20, title="Old note")
		self.add("CRM Task", busy, 2, title="New task")
		self.add("FCRM Note", quiet, 15, title="Note")

		rows = get_last_activity("CRM Lead", [busy, quiet, idle])
		self.assertEqual(
			[(row["name"], row["type"]) for row in rows], [(idle, "log"), (quiet, "note"), (busy, "task")]
		)
		self.assertEqual(
			[row["name"] for row in get_last_activity("CRM Lead", [busy, quiet, idle], 1)], [idle]
		)

	def test_records_the_user_cannot_read_are_left_out(self):
		own, other = self.lead(SALES_USER), self.lead(OTHER_SALES_USER)
		frappe.set_user(SALES_USER)
		self.addCleanup(frappe.set_user, "Administrator")
		self.assertEqual([row["name"] for row in get_last_activity("CRM Lead", [own, other])], [own])

	def test_more_than_50_names_or_a_doctype_outside_crm_is_refused(self):
		with self.assertRaises(frappe.ValidationError):
			get_last_activity("CRM Lead", [f"CRM-LEAD-{index}" for index in range(51)])
		with self.assertRaises(frappe.DoesNotExistError):
			get_last_activity("FCRM Settings", ["FCRM Settings"])
		self.assertEqual(get_last_activity("CRM Lead", []), [])

	def test_is_a_read_only_read_that_does_not_write(self):
		lead = self.lead()
		writes = frappe.db.transaction_writes
		get_last_activity("CRM Lead", [lead])
		self.assertEqual(frappe.db.transaction_writes, writes)
		self.assertTrue(get_last_activity.read_only)

	def whatsapp(self, lead, days, **values):
		message = frappe.get_doc(
			{
				"doctype": "WA Message",
				"direction": "Incoming",
				"message": "Any update?",
				"reference_doctype": "CRM Lead",
				"reference_docname": lead,
				**values,
			}
		)
		message.flags.ignore_mandatory = True
		message.db_insert()
		backdate("WA Message", message.name, days)

	def comment(self, lead, comment_type, days):
		comment = frappe.get_doc(
			{
				"doctype": "Comment",
				"comment_type": comment_type,
				"reference_doctype": "CRM Lead",
				"reference_name": lead,
				"content": "Spoke to them",
			}
		).insert(ignore_permissions=True)
		backdate("Comment", comment.name, days)

	def email(self, lead, days):
		email = frappe.get_doc(
			{
				"doctype": "Communication",
				"communication_type": "Communication",
				"communication_medium": "Email",
				"subject": "Renewal",
				"reference_doctype": "CRM Lead",
				"reference_name": lead,
			}
		).insert(ignore_permissions=True)
		frappe.db.set_value("Communication", email.name, "communication_date", days_ago(days))

	def version(self, lead, days):
		doc = frappe.get_doc("CRM Lead", lead)
		doc.flags.ignore_mandatory = True
		doc.organization = "Idlewick Mills"
		doc.save(ignore_permissions=True, ignore_version=False)
		frappe.db.set_value(
			"Version", {"ref_doctype": "CRM Lead", "docname": lead}, "creation", days_ago(days)
		)
