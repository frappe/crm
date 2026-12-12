import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import add_days, now_datetime

from crm.api import inactive
from crm.fcrm.doctype.crm_deal.test_crm_deal import create_test_deal
from crm.tests.test_record_api import AgentApiRules, make_sales_user


class TestInactiveApiRules(AgentApiRules, IntegrationTestCase):
	api_module = inactive
	methods = frozenset({"get_inactive_records"})
	reads = frozenset({"get_inactive_records"})

	def test_read_is_marked_read_only(self):
		self.assertTrue(getattr(inactive.get_inactive_records, "read_only", False))


class TestGetInactiveRecords(IntegrationTestCase):
	def make_deal(self, label, value=80000, status="Qualification", age=30):
		deal = create_test_deal(organization=f"Inactive API {label}", status=status, deal_value=value)
		when = add_days(now_datetime(), -age)
		for table, column in (
			("tabCRM Deal", "name"),
			("tabVersion", "docname"),
			("tabComment", "reference_name"),
		):
			frappe.db.sql(
				f"update `{table}` set creation=%s, modified=%s where {column}=%s", (when, when, deal.name)
			)
		return deal.name

	def names(self, **kwargs):
		return {r["name"] for r in inactive.get_inactive_records(**kwargs, limit=200)["records"]}

	def test_returns_open_deals_with_no_activity_and_the_response_shape(self):
		stale = self.make_deal("Stale")
		recent = self.make_deal("Recent", age=3)
		result = inactive.get_inactive_records(min_deal_value=50000, limit=200)

		self.assertEqual(set(result), {"total", "records"})
		row = next(r for r in result["records"] if r["name"] == stale)
		self.assertEqual(
			set(row),
			{
				"name",
				"organization",
				"status",
				"deal_value",
				"deal_owner",
				"last_activity_date",
				"days_without_activity",
			},
		)
		self.assertGreaterEqual(row["days_without_activity"], 29)
		self.assertNotIn(recent, self.names(min_deal_value=50000))

	def test_any_timeline_activity_counts(self):
		with_note = self.make_deal("Note")
		with_task = self.make_deal("Task")
		frappe.get_doc(
			{
				"doctype": "FCRM Note",
				"title": "n",
				"reference_doctype": "CRM Deal",
				"reference_docname": with_note,
			}
		).insert()
		frappe.get_doc(
			{
				"doctype": "CRM Task",
				"title": "t",
				"reference_doctype": "CRM Deal",
				"reference_docname": with_task,
			}
		).insert()
		self.assertFalse({with_note, with_task} & self.names())

	def test_value_and_status_filters(self):
		cheap = self.make_deal("Cheap", value=45000)
		won_status = frappe.db.get_value("CRM Deal Status", {"type": "Won"}, "name")
		won = self.make_deal("Won", status=won_status)
		found = self.names(min_deal_value=50000)
		self.assertNotIn(cheap, found)
		self.assertNotIn(won, found)

	def test_rows_carry_real_field_names_for_reuse(self):
		self.make_deal("Reuse")
		lead = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Idle", "last_name": "Lead"}).insert()
		when = add_days(now_datetime(), -30)
		frappe.db.sql(
			"update `tabCRM Lead` set creation=%s, modified=%s where name=%s", (when, when, lead.name)
		)
		frappe.db.sql("update `tabVersion` set creation=%s where docname=%s", (when, lead.name))
		computed = {"last_activity_date", "days_without_activity"}
		for doctype in ("CRM Deal", "CRM Lead"):
			rows = inactive.get_inactive_records(doctype=doctype, limit=200)["records"]
			self.assertTrue(rows, doctype)
			fields = set(rows[0]) - computed
			self.assertTrue(
				fields <= {f.fieldname for f in frappe.get_meta(doctype).fields} | {"name"}, doctype
			)

	def test_pages_with_limit_and_start(self):
		for label in ("Page A", "Page B", "Page C"):
			self.make_deal(label)
		total = inactive.get_inactive_records(limit=200)["total"]
		page = inactive.get_inactive_records(limit=2, start=1)
		self.assertEqual(page["total"], total)
		self.assertEqual(len(page["records"]), 2)

	def test_pages_cover_every_record_once_oldest_activity_first(self):
		made = {self.make_deal(f"Order {age}", age=age) for age in (40, 35, 30, 25, 20)}
		total = inactive.get_inactive_records(limit=2)["total"]
		rows, start = [], 0
		while start < total:
			rows += inactive.get_inactive_records(limit=2, start=start)["records"]
			start += 2
		names = [r["name"] for r in rows]
		self.assertEqual(len(names), total)
		self.assertEqual(len(set(names)), total)
		self.assertTrue(made <= set(names))
		dates = [r["last_activity_date"] for r in rows]
		self.assertEqual(dates, sorted(dates))

	def test_activity_on_the_source_lead_counts_for_its_deal(self):
		lead = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Source", "last_name": "Lead"}).insert()
		deal = self.make_deal("From Lead")
		frappe.db.set_value("CRM Deal", deal, "lead", lead.name, update_modified=False)
		self.assertIn(deal, self.names())
		frappe.get_doc(
			{
				"doctype": "FCRM Note",
				"title": "n",
				"reference_doctype": "CRM Lead",
				"reference_docname": lead.name,
			}
		).insert()
		self.assertNotIn(deal, self.names())

	def test_counts_and_lists_only_what_the_user_can_read(self):
		user = make_sales_user("inactive.api.rep@example.com")
		own = self.make_deal("Rep Own")
		other = self.make_deal("Rep Other")
		frappe.db.set_value("CRM Deal", own, "deal_owner", user, update_modified=False)
		with self.set_user(user):
			result = inactive.get_inactive_records(limit=200)
		names = {r["name"] for r in result["records"]}
		self.assertIn(own, names)
		self.assertNotIn(other, names)
		self.assertEqual(result["total"], len(names))
