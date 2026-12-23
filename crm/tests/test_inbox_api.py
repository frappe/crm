from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import add_days, now_datetime

from crm.api import inbox as inbox_api
from crm.api.inbox import get_counts, get_item, get_items, mark_done, mark_read, mark_unread, snooze, unsnooze
from crm.api.inbox.actions import ItemAction
from crm.api.inbox.writers import set_items
from crm.tests.test_home import AGENT, MANAGER, make_user
from crm.tests.test_inbox import ITEM, items
from crm.tests.test_interactions import at, make_communication, make_deal, make_lead
from crm.tests.test_record_api import AgentApiRules
from crm.tests.test_reply_alerts import assign_to
from crm.tests.test_team_widgets import hierarchy_node

OUTSIDER = "inbox.outsider@example.com"
ITEM_KEYS = {
	"name",
	"user",
	"reference_doctype",
	"reference_name",
	"status",
	"snoozed_until",
	"until_reply",
	"is_read",
	"last_message_at",
	"last_channel",
	"last_preview",
	"last_source_doctype",
	"last_source_name",
	"sender",
	"sender_name",
	"title",
	"email_count",
}


class TestInboxApiRules(AgentApiRules, IntegrationTestCase):
	api_module = inbox_api
	methods = frozenset(
		{
			"get_items",
			"get_item",
			"get_counts",
			"get_view_counts",
			"mark_done",
			"snooze",
			"unsnooze",
			"mark_read",
			"mark_unread",
			"get_sender_messages",
			"get_possible_matches",
			"link",
			"discard",
		}
	)
	reads = frozenset(
		{
			"get_items",
			"get_item",
			"get_counts",
			"get_view_counts",
			"get_sender_messages",
			"get_possible_matches",
		}
	)


class InboxApiTestCase(IntegrationTestCase):
	def setUp(self):
		make_user(AGENT, "Sales User")
		make_user(MANAGER, "Sales User", "Sales Manager")
		make_user(OUTSIDER, "Sales User")
		frappe.db.set_single_value("FCRM Settings", "enable_sales_hierarchy", 0)
		frappe.db.delete(ITEM)
		self.addCleanup(frappe.set_user, "Administrator")

	def inbound(self, *users, minutes=0, doctype="CRM Lead") -> str:
		name = make_lead() if doctype == "CRM Lead" else make_deal(make_lead())
		if users:
			assign_to(doctype, name, *users)
		make_communication(doctype, name, "Received", at(minutes))
		return name

	def names(self, **kwargs) -> list[str]:
		return [row["reference_name"] for row in get_items(**kwargs)]

	def item(self, record: str, user: str | None):
		return items(reference_name=record, user=user or ("is", "not set"))[0].name


class TestGetItems(InboxApiTestCase):
	def test_rows_have_the_item_fields_and_the_title_newest_first(self):
		older = self.inbound(AGENT, minutes=0)
		newer = self.inbound(AGENT, minutes=5, doctype="CRM Deal")
		frappe.set_user(AGENT)
		rows = get_items()
		self.assertEqual([row["reference_name"] for row in rows], [newer, older])
		self.assertEqual(set(rows[0]), ITEM_KEYS)
		self.assertEqual(rows[1]["title"], "Interactions")
		self.assertEqual(rows[1]["sender"], "customer@example.com")

	def test_folders_scope_and_channel(self):
		lead = self.inbound(AGENT)
		unassigned = self.inbound()
		frappe.db.set_value(ITEM, self.item(lead, AGENT), "status", "Done")

		frappe.set_user(MANAGER)
		self.assertEqual(self.names(scope="unassigned"), [unassigned])
		self.assertEqual(self.names(scope="user", user=AGENT), [])
		self.assertEqual(self.names(folder="Done", scope="user", user=AGENT), [lead])
		self.assertEqual(self.names(scope="all", channel="WhatsApp"), [])
		self.assertIn(unassigned, self.names(scope="all", channel="Email"))

	def test_sales_user_sees_only_items_on_records_they_can_read(self):
		self.inbound(AGENT)
		hidden = self.inbound(OUTSIDER)
		unassigned = self.inbound()
		frappe.set_user(AGENT)
		self.assertEqual(len(self.names()), 1)
		for scope in ("all", "unassigned"):
			self.assertNotIn(hidden, self.names(scope=scope))
			self.assertNotIn(unassigned, self.names(scope=scope))
		self.assertEqual(self.names(scope="user", user=OUTSIDER), [])

	def test_manager_in_the_hierarchy_sees_their_team_only(self):
		frappe.db.set_single_value("FCRM Settings", "enable_sales_hierarchy", 1)
		frappe.db.delete("CRM Sales Hierarchy", {"user": ["in", [AGENT, MANAGER, OUTSIDER]]})
		hierarchy_node(AGENT, reports_to=hierarchy_node(MANAGER, is_group=1))
		hierarchy_node(OUTSIDER)
		team = self.inbound(AGENT)
		outside = self.inbound(OUTSIDER)

		frappe.set_user(MANAGER)
		self.assertEqual(self.names(scope="user", user=AGENT), [team])
		self.assertEqual(self.names(scope="user", user=OUTSIDER), [])
		self.assertNotIn(outside, self.names(scope="all"))

	def test_pages_on_one_time_neither_skip_nor_repeat_an_item(self):
		records = [self.inbound(AGENT) for _ in range(4)]
		frappe.set_user(AGENT)
		paged = [self.names(start=start, page_length=1)[0] for start in range(4)]
		self.assertCountEqual(paged, records)
		self.assertEqual(paged, self.names())

	def test_page_length_is_bounded(self):
		with self.assertRaises(frappe.ValidationError):
			get_items(page_length=101)


class TestGetItem(InboxApiTestCase):
	def test_any_folder_or_holder_the_user_can_see_as_a_get_items_row(self):
		lead = self.inbound(AGENT, MANAGER)
		done = self.item(lead, AGENT)
		frappe.db.set_value(ITEM, done, "status", "Done")
		frappe.set_user(AGENT)
		row = get_item(done)
		self.assertEqual(set(row), ITEM_KEYS)
		self.assertEqual(row["status"], "Done")
		self.assertEqual((row["sender"], row["sender_name"]), ("customer@example.com", None))
		self.assertEqual(get_item(self.item(lead, MANAGER))["user"], MANAGER)

	def test_an_unassigned_deal_item(self):
		deal = self.inbound(doctype="CRM Deal")
		frappe.set_user(MANAGER)
		row = get_item(self.item(deal, None))
		self.assertEqual((row["reference_doctype"], row["user"]), ("CRM Deal", None))

	def test_missing_and_unreadable_items_look_the_same(self):
		hidden = self.item(self.inbound(OUTSIDER), OUTSIDER)
		frappe.set_user(AGENT)
		for name in (hidden, "no-such-item"):
			with self.assertRaises(frappe.DoesNotExistError):
				get_item(name)


class TestItemActions(InboxApiTestCase):
	def test_own_items_take_done_snooze_and_read_state(self):
		lead = self.inbound(AGENT)
		name = self.item(lead, AGENT)
		frappe.set_user(AGENT)

		mark_read([name])
		self.assertEqual(frappe.db.get_value(ITEM, name, "is_read"), 1)
		mark_unread([name])
		self.assertEqual(frappe.db.get_value(ITEM, name, "is_read"), 0)

		until = add_days(now_datetime(), 1)
		snooze([name], until=str(until))
		self.assertEqual(frappe.db.get_value(ITEM, name, ["status", "until_reply"]), ("Snoozed", 0))
		self.assertEqual(get_counts(), {"inbox": 0, "snoozed": 1, "unmatched": 0})

		snooze([name], until_reply=True)
		self.assertEqual(frappe.db.get_value(ITEM, name, ["snoozed_until", "until_reply"]), (None, 1))

		mark_done([name])
		self.assertEqual(frappe.db.get_value(ITEM, name, "status"), "Done")
		self.assertEqual(get_counts(), {"inbox": 0, "snoozed": 0, "unmatched": 0})

	def test_unsnooze_moves_snoozed_items_back_and_keeps_their_read_state(self):
		timed, by_reply = (self.item(self.inbound(AGENT, minutes=m), AGENT) for m in (0, 1))
		frappe.set_user(AGENT)
		mark_read([timed])
		snooze([timed], until=str(add_days(now_datetime(), 1)))
		snooze([by_reply], until_reply=True)
		self.assertEqual(get_counts(), {"inbox": 0, "snoozed": 2, "unmatched": 0})

		unsnooze([timed, by_reply])
		fields = ["status", "snoozed_until", "until_reply", "is_read"]
		self.assertEqual(frappe.db.get_value(ITEM, timed, fields), ("Open", None, 0, 1))
		self.assertEqual(frappe.db.get_value(ITEM, by_reply, fields), ("Open", None, 0, 0))
		self.assertEqual(get_counts(), {"inbox": 2, "snoozed": 0, "unmatched": 0})

		unsnooze([timed])
		self.assertEqual(frappe.db.get_value(ITEM, timed, "status"), "Open")

	def test_unsnooze_leaves_an_item_done_in_the_meantime(self):
		name = self.item(self.inbound(AGENT), AGENT)
		frappe.set_user(AGENT)
		snooze([name], until_reply=True)
		action = ItemAction([name])
		frappe.db.set_value(ITEM, name, "status", "Done")
		set_items(action.items, {"status": "Open"}, status="Snoozed")
		self.assertEqual(frappe.db.get_value(ITEM, name, "status"), "Done")

	def test_unsnooze_refuses_done_and_teammates_items(self):
		name = self.item(self.inbound(AGENT), AGENT)
		frappe.set_user(AGENT)
		snooze([name], until_reply=True)
		frappe.set_user(MANAGER)
		with self.assertRaises(frappe.PermissionError):
			unsnooze([name])
		frappe.set_user(AGENT)
		mark_done([name])
		with self.assertRaises(frappe.ValidationError):
			unsnooze([name])
		self.assertEqual(frappe.db.get_value(ITEM, name, "status"), "Done")

	def test_snooze_refuses_done_items_and_moves_snoozed_ones(self):
		name = self.item(self.inbound(AGENT), AGENT)
		frappe.set_user(AGENT)
		later, latest = (add_days(now_datetime(), days).replace(microsecond=0) for days in (1, 2))
		snooze([name], until=str(later))
		snooze([name], until=str(latest))
		self.assertEqual(frappe.db.get_value(ITEM, name, ["status", "snoozed_until"]), ("Snoozed", latest))

		mark_done([name])
		with self.assertRaises(frappe.ValidationError):
			snooze([name], until_reply=True)
		self.assertEqual(frappe.db.get_value(ITEM, name, "status"), "Done")

	def test_snooze_leaves_an_item_done_in_the_meantime(self):
		name = self.item(self.inbound(AGENT), AGENT)
		frappe.set_user(AGENT)

		def done_in_parallel(items, message):
			frappe.db.set_value(ITEM, name, "status", "Done")

		with patch("crm.api.inbox.actions.refuse_done", side_effect=done_in_parallel):
			snooze([name], until_reply=True)
		self.assertEqual(frappe.db.get_value(ITEM, name, ["status", "until_reply"]), ("Done", 0))

	def test_snooze_needs_a_future_time_or_until_reply(self):
		name = self.item(self.inbound(AGENT), AGENT)
		frappe.set_user(AGENT)
		with self.assertRaises(frappe.ValidationError):
			snooze([name])
		with self.assertRaises(frappe.ValidationError):
			snooze([name], until=str(add_days(now_datetime(), -1)))
		with self.assertRaises(frappe.ValidationError):
			snooze([name], until=str(add_days(now_datetime(), 1)), until_reply=True)

	def test_a_teammates_items_are_read_only(self):
		name = self.item(self.inbound(AGENT), AGENT)
		frappe.set_user(MANAGER)
		for action in (mark_done, mark_read, lambda names: snooze(names, until_reply=True)):
			with self.assertRaises(frappe.PermissionError):
				action([name])
		self.assertEqual(frappe.db.get_value(ITEM, name, "status"), "Open")

	def test_done_on_unassigned_clears_it_for_everyone_but_snooze_is_refused(self):
		name = self.item(self.inbound(), None)
		frappe.set_user(MANAGER)
		with self.assertRaises(frappe.PermissionError):
			snooze([name], until_reply=True)
		mark_done([name])
		self.assertEqual(frappe.db.get_value(ITEM, name, "status"), "Done")

	def test_sales_user_cannot_clear_unassigned_items_they_cannot_read(self):
		name = self.item(self.inbound(), None)
		frappe.set_user(AGENT)
		with self.assertRaises(frappe.PermissionError):
			mark_done([name])

	def test_missing_items_and_empty_lists_fail(self):
		frappe.set_user(AGENT)
		with self.assertRaises(frappe.DoesNotExistError):
			mark_done(["no-such-item"])
		with self.assertRaises(frappe.ValidationError):
			mark_done([])
