import json

import frappe
from frappe.tests import IntegrationTestCase

from crm.api import setup
from crm.api.setup import stages as stages_api
from crm.api.setup.deal_stages import get_probabilities
from crm.api.setup.stage_references import TEXT_SOURCES
from crm.tests.test_home import make_user
from crm.tests.test_record_api import AgentApiRules


def get_open_stages() -> list[str]:
	return frappe.get_all(
		"CRM Deal Status", {"type": ("not in", ("Won", "Lost"))}, pluck="name", order_by="position asc"
	)


def get_order() -> list[str]:
	return frappe.get_all("CRM Deal Status", pluck="name", order_by="position asc")


def keep(*names) -> list[dict]:
	return [{"name": name, "label": name} for name in names]


def make_deal(status: str) -> str:
	deal = frappe.get_doc(doctype="CRM Deal", status=status)
	deal.name = frappe.generate_hash(length=10)
	deal.db_insert()
	return deal.name


class TestDealStagesApiRules(AgentApiRules, IntegrationTestCase):
	api_module = stages_api
	methods = frozenset({"save_deal_stages"})


class TestSaveDealStages(IntegrationTestCase):
	def setUp(self):
		# the site's own filters and conditions may name a stage; each test rolls back
		for doctype, _kind, for_field, _fields in TEXT_SOURCES:
			frappe.db.delete(doctype, {for_field: "CRM Deal"})
		self.open = get_open_stages()
		self.assertGreaterEqual(len(self.open), 3, "the default deal statuses")
		self.closed = [name for name in get_order() if name not in self.open]

	def save(self, stages, currency=None):
		return setup.save_deal_stages(stages, currency)

	def test_answers_at_the_package_path(self):
		self.assertIn(frappe.get_attr("crm.api.setup.save_deal_stages"), frappe.whitelisted)

	def test_rename_keeps_deals_and_kanban_columns(self):
		first, second, *rest = self.open
		deal = make_deal(second)
		view = frappe.get_doc(
			doctype="CRM View Settings",
			label="Stage board",
			dt="CRM Deal",
			type="kanban",
			column_field="status",
			kanban_columns=json.dumps([{"name": second, "order": [deal]}]),
		).insert(ignore_permissions=True)

		result = self.save([*keep(first), {"name": second, "label": "Discovery call"}, *keep(*rest)])

		self.assertEqual(frappe.db.get_value("CRM Deal", deal, "status"), "Discovery call")
		self.assertFalse(frappe.db.exists("CRM Deal Status", second))
		columns = json.loads(frappe.db.get_value("CRM View Settings", view.name, "kanban_columns"))
		self.assertEqual(columns, [{"name": "Discovery call", "order": [deal]}])
		self.assertEqual(result["moved"], [])
		self.assertEqual([stage["name"] for stage in result["deal_stages"]][:2], [first, "Discovery call"])

	def test_removed_stage_moves_its_deals_to_the_kept_stage_before_it(self):
		first, second, third, *rest = self.open
		deal = make_deal(third)
		view = frappe.get_doc(
			doctype="CRM View Settings",
			label="Stage board",
			dt="CRM Deal",
			type="kanban",
			column_field="status",
			kanban_columns=json.dumps([{"name": third, "order": [deal]}, {"name": first, "order": []}]),
		).insert(ignore_permissions=True)

		result = self.save(keep(first, *rest))

		self.assertEqual(frappe.db.get_value("CRM Deal", deal, "status"), first)
		self.assertFalse(frappe.db.exists("CRM Deal Status", second))
		self.assertFalse(frappe.db.exists("CRM Deal Status", third))
		moved = {row["status"]: row for row in result["moved"]}
		self.assertEqual(moved[third]["to"], first)
		self.assertGreaterEqual(moved[third]["deals"], 1)
		columns = json.loads(frappe.db.get_value("CRM View Settings", view.name, "kanban_columns"))
		self.assertEqual([column["name"] for column in columns], [first])

	def test_removed_first_stage_moves_back_to_the_new_first_stage(self):
		first, second, *rest = self.open
		deal = make_deal(first)
		result = self.save([{"label": "Inbound"}, *keep(second, *rest)])
		self.assertEqual(frappe.db.get_value("CRM Deal", deal, "status"), "Inbound")
		self.assertEqual(get_order(), ["Inbound", second, *rest, *self.closed])
		self.assertEqual(frappe.db.get_value("CRM Deal Status", "Inbound", "type"), "Open")
		self.assertEqual(result["moved"][0]["to"], "Inbound")
		colors = frappe.get_all("CRM Deal Status", {"name": ("in", get_open_stages())}, pluck="color")
		self.assertEqual(len(colors), len(set(colors)))

	def test_removed_first_stage_moves_to_the_first_kept_stage_when_its_name_is_taken(self):
		first, second, third, *rest = self.open
		deal = make_deal(first)
		# the new first stage takes the name `second` gives up
		self.save([{"label": second}, {"name": second, "label": "Scoping"}, *keep(third, *rest)])
		self.assertEqual(frappe.db.get_value("CRM Deal", deal, "status"), "Scoping")
		self.assertEqual(get_order(), [second, "Scoping", third, *rest, *self.closed])

	def test_new_pipeline_replaces_every_open_stage(self):
		deal = make_deal(self.open[1])
		result = self.save([{"label": "Lead in"}, {"label": "Demo booked"}])
		self.assertEqual(get_order(), ["Lead in", "Demo booked", *self.closed])
		self.assertEqual(frappe.db.get_value("CRM Deal", deal, "status"), "Lead in")
		self.assertEqual({row["to"] for row in result["moved"]}, {"Lead in"})

	def test_new_stages_are_placed_with_type_color_and_probability(self):
		first, second, *rest = self.open
		self.save([{"label": "Inbound"}, *keep(first), {"label": "Scoping"}, *keep(second, *rest)])
		self.assertEqual(get_order(), ["Inbound", first, "Scoping", second, *rest, *self.closed])
		inbound = frappe.db.get_value(
			"CRM Deal Status", "Inbound", ["type", "color", "probability"], as_dict=True
		)
		self.assertEqual(inbound.type, "Open")
		scoping = frappe.db.get_value("CRM Deal Status", "Scoping", ["type", "probability"], as_dict=True)
		self.assertEqual(scoping.type, "Ongoing")
		self.assertEqual(frappe.get_all("CRM Deal Status", {"type": "Open"}, pluck="name"), ["Inbound"])
		low, high = (frappe.db.get_value("CRM Deal Status", name, "probability") for name in (first, second))
		self.assertEqual(scoping.probability, round((low + high) / 2))
		colors = frappe.get_all("CRM Deal Status", {"name": ("in", get_open_stages())}, pluck="color")
		self.assertNotIn(inbound.color, ("green", "red"))
		self.assertEqual(colors.count(inbound.color), 1)

	def test_reorder_and_swap_names(self):
		first, second, *rest = self.open
		deal = make_deal(first)
		self.save([{"name": second, "label": first}, {"name": first, "label": second}, *keep(*rest)])
		self.assertEqual(frappe.db.get_value("CRM Deal", deal, "status"), second)
		self.assertEqual(get_open_stages()[:2], [first, second])

	def test_rename_chain_and_change_of_case(self):
		first, second, third, *rest = self.open
		deal = make_deal(first)
		self.save(
			[{"name": first, "label": second}, {"name": second, "label": "Brand new"}, *keep(third, *rest)]
		)
		self.assertEqual(frappe.db.get_value("CRM Deal", deal, "status"), second)
		self.save([{"name": second, "label": second.upper()}, *keep("Brand new", third, *rest)])
		self.assertEqual(get_open_stages()[0], second.upper())

	def test_new_stage_named_like_a_removed_one_keeps_it(self):
		first, *rest = self.open
		deal = make_deal(first)
		result = self.save([*keep(*rest), {"label": first.lower()}])
		self.assertEqual(frappe.db.get_value("CRM Deal", deal, "status"), first.lower())
		self.assertEqual(result["moved"], [])

	def test_bad_stages_are_refused(self):
		first, second, *rest = self.open
		won = frappe.db.get_value("CRM Deal Status", {"type": "Won"})
		for stages in (
			[],
			[{"label": " "}],
			[*keep(first), {"label": first.upper()}],
			[*keep(first), {"label": won}],
			[{"name": won, "label": "Closed"}],
			[{"name": "No such stage", "label": "Any"}],
			[*keep(first), {"name": first, "label": "Again"}],
			[{"label": f"Stage {index}"} for index in range(51)],
			[{"name": [first], "label": "Any"}],
			[{"label": 5}],
		):
			with self.subTest(stages=stages), self.assertRaises(frappe.ValidationError):
				self.save(stages)
		self.assertEqual(get_open_stages(), self.open)

	def test_removed_first_stage_leaves_the_next_one_open(self):
		# a new deal with no status starts in the Open stage, so one must remain
		first, second, *rest = self.open
		self.save(keep(second, *rest))
		self.assertEqual(frappe.get_all("CRM Deal Status", {"type": "Open"}, pluck="name"), [second])

	def test_new_deals_start_in_the_new_first_stage(self):
		from crm.api.settings.web_forms import _default_status

		# Qualification, kept but no longer first, stops taking new deals
		self.save([{"label": "Discovery"}, *keep(*self.open)])
		deal = frappe.new_doc("CRM Deal")
		deal.validate_status()
		self.assertEqual(deal.status, "Discovery")
		self.assertEqual(_default_status("CRM Deal"), "Discovery")

	def test_more_stages_than_the_piece_shows_are_refused(self):
		for index in range(50):
			frappe.get_doc(doctype="CRM Deal Status", deal_status=f"Extra {index}", type="Ongoing").insert()
		with self.assertRaises(frappe.ValidationError):
			self.save(keep(*self.open))

	def test_stage_named_in_a_condition_cannot_change(self):
		first, second, *rest = self.open
		frappe.get_doc(
			doctype="CRM View Settings",
			label="Late deals",
			dt="CRM Deal",
			type="list",
			filters=json.dumps({"status": second}),
		).insert(ignore_permissions=True)
		for stages in (keep(first, *rest), [*keep(first), {"name": second, "label": "Other"}, *keep(*rest)]):
			with self.subTest(stages=stages), self.assertRaises(frappe.ValidationError) as caught:
				self.save(stages)
			self.assertIn("Deals view <strong>Late deals</strong>", str(caught.exception))
		self.assertEqual(get_open_stages(), self.open)
		# moving it around is fine
		self.save(keep(second, first, *rest))

	def test_currency_is_set_once(self):
		frappe.db.set_single_value("FCRM Settings", "currency", None)
		currency = frappe.db.get_value("Currency", {}, "name")
		other = frappe.db.get_value("Currency", {"name": ("!=", currency)}, "name")
		self.assertEqual(self.save(keep(*self.open), currency)["currency"], currency)
		self.assertEqual(self.save(keep(*self.open), currency)["currency"], currency)
		self.assertEqual(self.save(keep(*self.open))["currency"], currency)
		with self.assertRaises(frappe.ValidationError):
			self.save(keep(*self.open), other)
		frappe.db.set_single_value("FCRM Settings", "currency", None)
		with self.assertRaises(frappe.ValidationError):
			self.save(keep(*self.open), "No such currency")

	def test_only_system_managers(self):
		self.addCleanup(frappe.set_user, "Administrator")
		frappe.set_user(make_user("stages.manager@example.com", "Sales Manager"))
		with self.assertRaises(frappe.PermissionError):
			self.save(keep(*self.open))

	def test_status_reads_the_stages_back(self):
		deal = make_deal(self.open[0])
		state = setup.get_setup_status()
		self.assertEqual([stage["name"] for stage in state["deal_stages"]], get_order())
		counts = {stage["name"]: stage["deals"] for stage in state["deal_stages"]}
		self.assertEqual(counts[self.open[0]], frappe.db.count("CRM Deal", {"status": self.open[0]}))
		self.assertTrue(frappe.db.exists("CRM Deal", deal))

	def test_pipeline_is_a_step(self):
		setup.set_step("pipeline", "done")
		self.assertEqual(setup.get_setup_status()["setup_steps"]["pipeline"], "done")


class TestProbabilities(IntegrationTestCase):
	def test_new_stages_sit_between_their_neighbours(self):
		self.assertEqual(get_probabilities([10, None, 50]), [10, 30, 50])
		self.assertEqual(get_probabilities([None, None, 70]), [23, 47, 70])
		self.assertEqual(get_probabilities([90, None]), [90, 95])
		self.assertEqual(get_probabilities([None]), [50])
