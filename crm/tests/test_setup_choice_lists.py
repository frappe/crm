import json

import frappe
from frappe.tests import IntegrationTestCase

from crm.api import setup
from crm.api.setup import choice_lists
from crm.api.setup.stage_references import TEXT_SOURCES
from crm.tests.test_home import make_user
from crm.tests.test_record_api import AgentApiRules


def keep(*names) -> list[dict]:
	return [{"name": name, "label": name} for name in names]


def make_record(doctype: str, **values) -> str:
	doc = frappe.get_doc(doctype=doctype, **values)
	doc.name = frappe.generate_hash(length=10)
	doc.db_insert()
	return doc.name


def get_rows(key: str) -> list[dict]:
	return setup.get_setup_status()[key]


def row_of(key: str, name: str) -> dict:
	return next(row for row in get_rows(key) if row["name"] == name)


class TestChoiceListsApiRules(AgentApiRules, IntegrationTestCase):
	api_module = choice_lists
	methods = frozenset({"save_choice_list"})


class ChoiceListTestCase(IntegrationTestCase):
	def setUp(self):
		# the site's own filters and conditions may name a row; each test rolls back
		for doctype, _kind, for_field, _fields in TEXT_SOURCES:
			frappe.db.delete(doctype, {for_field: ("in", ("CRM Lead", "CRM Deal"))})

	def save(self, key, rows):
		return setup.save_choice_list(key, rows)


class TestLeadStatuses(ChoiceListTestCase):
	def setUp(self):
		super().setUp()
		self.open = [row["name"] for row in get_rows("lead_statuses") if row["type"] not in ("Won", "Lost")]
		self.closed = [row["name"] for row in get_rows("lead_statuses") if row["type"] in ("Won", "Lost")]
		self.assertGreaterEqual(len(self.open), 3, "the default lead statuses")

	def test_answers_at_the_package_path(self):
		self.assertIn(frappe.get_attr("crm.api.setup.save_choice_list"), frappe.whitelisted)

	def test_removed_status_moves_its_leads_to_the_kept_status_before_it(self):
		first, second, *rest = self.open
		lead = make_record("CRM Lead", first_name="Asha", status=second)
		result = self.save("lead_statuses", keep(first, *rest))
		self.assertEqual(frappe.db.get_value("CRM Lead", lead, "status"), first)
		self.assertFalse(frappe.db.exists("CRM Lead Status", second))
		self.assertEqual(result["moved"][0]["name"], second)
		self.assertEqual(result["moved"][0]["to"], first)
		self.assertGreaterEqual(result["moved"][0]["records"], 1)

	def test_first_row_becomes_open_and_end_statuses_stay_last(self):
		first, *rest = self.open
		self.save("lead_statuses", [{"label": "Site visit booked"}, *keep(first, *rest)])
		order = frappe.get_all("CRM Lead Status", pluck="name", order_by="position asc")
		self.assertEqual(order, ["Site visit booked", first, *rest, *self.closed])
		self.assertEqual(
			frappe.get_all("CRM Lead Status", {"type": "Open"}, pluck="name"), ["Site visit booked"]
		)
		color = frappe.db.get_value("CRM Lead Status", "Site visit booked", "color")
		self.assertNotIn(color, ("green", "teal", "red", "purple"))
		for name in self.closed:
			self.assertIn(frappe.db.get_value("CRM Lead Status", name, "type"), ("Won", "Lost"))

	def test_rename_keeps_leads_and_kanban_columns(self):
		first, *rest = self.open
		lead = make_record("CRM Lead", first_name="Ravi", status=first)
		view = frappe.get_doc(
			doctype="CRM View Settings",
			label="Lead board",
			dt="CRM Lead",
			type="kanban",
			column_field="status",
			kanban_columns=json.dumps([{"name": first, "order": [lead]}]),
		).insert(ignore_permissions=True)
		self.save("lead_statuses", [{"name": first, "label": "Fresh"}, *keep(*rest)])
		self.assertEqual(frappe.db.get_value("CRM Lead", lead, "status"), "Fresh")
		columns = json.loads(frappe.db.get_value("CRM View Settings", view.name, "kanban_columns"))
		self.assertEqual(columns, [{"name": "Fresh", "order": [lead]}])

	def test_end_statuses_are_not_rows(self):
		for rows in (
			[*keep(*self.open), {"label": self.closed[0]}],
			[{"name": self.closed[0], "label": "Won it"}],
		):
			with self.subTest(rows=rows), self.assertRaises(frappe.ValidationError):
				self.save("lead_statuses", rows)

	def test_status_named_in_a_leads_view_cannot_change(self):
		first, second, *rest = self.open
		frappe.get_doc(
			doctype="CRM View Settings",
			label="Cold leads",
			dt="CRM Lead",
			type="list",
			filters=json.dumps({"status": second}),
		).insert(ignore_permissions=True)
		with self.assertRaises(frappe.ValidationError) as caught:
			self.save("lead_statuses", keep(first, *rest))
		self.assertIn("Leads view <strong>Cold leads</strong>", str(caught.exception))

	def test_is_an_optional_step(self):
		setup.set_step("lead_statuses", "done")
		state = setup.get_setup_status()
		self.assertEqual(state["setup_steps"]["lead_statuses"], "done")
		self.assertNotIn("lead_statuses", state["setup_left"])


class TestLeadSources(ChoiceListTestCase):
	def setUp(self):
		super().setUp()
		self.sources = [row["name"] for row in get_rows("lead_sources")]
		for name in ("Email", "Web Form"):
			self.assertIn(name, self.sources, "the default lead sources")
		self.free = [name for name in self.sources if name not in ("Email", "Web Form", "WhatsApp")]

	def unused(self) -> str:
		return next(name for name in self.free if not row_of("lead_sources", name)["records"])

	def test_a_used_source_is_locked_and_cannot_be_removed(self):
		source = self.unused()
		make_record("CRM Lead", first_name="Mina", source=source)
		make_record("CRM Deal", source=source)
		self.assertEqual(
			row_of("lead_sources", source)["locked"], "Used by 1 lead and 1 deal, rename it instead"
		)
		with self.assertRaises(frappe.ValidationError):
			self.save("lead_sources", keep(*[name for name in self.sources if name != source]))
		self.assertTrue(frappe.db.exists("CRM Lead Source", source))

	def test_a_used_source_can_be_renamed(self):
		source = self.unused()
		lead = make_record("CRM Lead", first_name="Mina", source=source)
		rows = [{"name": name, "label": "Roof survey" if name == source else name} for name in self.sources]
		self.save("lead_sources", rows)
		self.assertEqual(frappe.db.get_value("CRM Lead", lead, "source"), "Roof survey")

	def test_unused_sources_go_and_new_ones_come(self):
		source = self.unused()
		result = self.save(
			"lead_sources", [*keep(*[n for n in self.sources if n != source]), {"label": "Solar fair"}]
		)
		names = [row["name"] for row in result["rows"]]
		self.assertNotIn(source, names)
		self.assertEqual(names[-1], "Solar fair")
		self.assertEqual(result["moved"], [])

	def test_fixed_sources_stay_as_they_are(self):
		self.assertEqual(row_of("lead_sources", "Email")["fixed"], True)
		self.assertTrue(row_of("lead_sources", "Email")["locked"])
		without_email = keep(*[name for name in self.sources if name != "Email"])
		renamed = [{"name": name, "label": "Mail" if name == "Email" else name} for name in self.sources]
		for rows in (without_email, renamed):
			with self.subTest(rows=rows), self.assertRaises(frappe.ValidationError):
				self.save("lead_sources", rows)
		self.assertTrue(frappe.db.exists("CRM Lead Source", "Email"))


class TestLostReasons(ChoiceListTestCase):
	def test_other_is_fixed_and_a_rename_keeps_the_description(self):
		reasons = [row["name"] for row in get_rows("lost_reasons")]
		self.assertTrue(row_of("lost_reasons", "Other")["fixed"])
		renamed = next(
			name for name in reasons if name != "Other" and not row_of("lost_reasons", name)["records"]
		)
		description = frappe.db.get_value("CRM Lost Reason", renamed, "description")
		rows = [{"name": name, "label": "Roof not suitable" if name == renamed else name} for name in reasons]
		self.save("lost_reasons", rows)
		self.assertEqual(
			frappe.db.get_value("CRM Lost Reason", "Roof not suitable", "description"), description
		)
		with self.assertRaises(frappe.ValidationError):
			self.save("lost_reasons", keep(*[name for name in reasons if name not in ("Other", renamed)]))


class TestSaveChoiceListRules(ChoiceListTestCase):
	def test_unknown_lists_and_bad_rows_are_refused(self):
		for key, rows in (
			("deal_stages", keep("Qualification")),
			("CRM Lead Source", keep("Email")),
			("lead_sources", []),
			("lead_sources", [{"label": " "}]),
			("lead_sources", [{"label": f"Source {index}"} for index in range(51)]),
			("lead_sources", [{"label": "Fair"}, {"label": "fair"}]),
			("lead_sources", [{"name": "No such source", "label": "Any"}]),
		):
			with (
				self.subTest(key=key, rows=rows),
				self.assertRaises((frappe.ValidationError, frappe.FrappeTypeError)),
			):
				self.save(key, rows)

	def test_only_system_managers(self):
		self.addCleanup(frappe.set_user, "Administrator")
		frappe.set_user(make_user("lists.manager@example.com", "Sales Manager"))
		with self.assertRaises(frappe.PermissionError):
			self.save("lost_reasons", keep("Other"))
