from unittest.mock import patch

import frappe
from frappe.desk.form.assign_to import remove as unassign

from crm.api.inbox import get_items, get_view_counts, mark_done
from crm.api.inbox.realtime import clear_shared_views, get_shared_views, notify
from crm.api.lists import delete_view, save_view, set_default_view
from crm.api.lists.views import get_views
from crm.tests.test_home import AGENT, MANAGER
from crm.tests.test_inbox import ITEM
from crm.tests.test_inbox_api import OUTSIDER, InboxApiTestCase
from crm.tests.test_reply_alerts import assign_to


class InboxViewsTestCase(InboxApiTestCase):
	def setUp(self):
		super().setUp()
		frappe.db.delete("CRM View Settings", {"dt": ITEM})
		clear_shared_views()
		self.addCleanup(clear_shared_views)

	def save(self, label, filters, **kwargs) -> str:
		# the counts are keyed by the name as text, as the sidebar's links are
		return str(save_view(doctype=ITEM, label=label, filters=filters, **kwargs)["name"])


class TestInboxViews(InboxViewsTestCase):
	def test_unread_only(self):
		read = self.inbound(AGENT)
		unread = self.inbound(AGENT, minutes=5)
		frappe.db.set_value(ITEM, self.item(read, AGENT), "is_read", 1)
		frappe.set_user(AGENT)
		self.assertEqual(self.names(), [unread, read])
		self.assertEqual(self.names(unread=True), [unread])
		self.assertEqual(len(get_items(unread=True, scope="all")), 1)

	def test_a_view_is_a_crm_view_settings_row_on_the_inbox_route(self):
		frappe.set_user(AGENT)
		name = self.save("WhatsApp", {"channel": "WhatsApp", "unread": 1}, is_pinned=True)
		view = frappe.get_doc("CRM View Settings", name)
		self.assertEqual((view.dt, view.route_name, view.user, view.pinned), (ITEM, "Inbox", AGENT, 1))
		self.assertEqual(frappe.parse_json(view.filters), {"channel": "WhatsApp", "unread": 1})

		set_default_view(name=name)
		self.assertEqual(next(v for v in get_views(ITEM) if str(v.name) == name).is_default, 1)

		# Assigned to me becomes the default again through the standard view
		standard = set_default_view(doctype=ITEM, view_type="list")["name"]
		self.assertEqual(next(v for v in get_views(ITEM) if v.name == standard).is_default, 1)

	def test_the_sidebar_gets_the_inbox_views(self):
		frappe.set_user(AGENT)
		name = self.save("WhatsApp", {"channel": "WhatsApp"}, is_pinned=True)
		self.assertIn(name, [str(view.name) for view in get_views(None)])

	def test_counts_are_unread_open_records_per_pinned_view(self):
		read = self.inbound(AGENT)
		self.inbound(AGENT, minutes=5)
		self.inbound(MANAGER, minutes=6)
		self.inbound(minutes=7)
		frappe.db.set_value(ITEM, self.item(read, AGENT), "is_read", 1)

		frappe.set_user(MANAGER)
		everyone = self.save("Everyone", {"scope": "all"}, is_pinned=True)
		agent = self.save("Agent", {"scope": "user", "user": AGENT}, is_pinned=True)
		self.save("Unpinned", {"scope": "all"})
		self.save("Public", {"scope": "all"}, is_public=True)
		self.assertEqual(get_view_counts(), {everyone: 3, agent: 1})

		frappe.set_user(AGENT)
		mine = self.save("Mine on WhatsApp", {"channel": "WhatsApp"}, is_pinned=True)
		self.assertEqual(get_view_counts(), {mine: 0})

	def test_unknown_filters_fall_back_as_the_address_does(self):
		self.inbound(AGENT)
		frappe.set_user(AGENT)
		odd = self.save("Odd", {"scope": "user", "channel": "Fax"}, is_pinned=True)
		self.assertEqual(get_view_counts(), {odd: 1})

	def test_counts_leave_out_records_the_user_cannot_read(self):
		self.inbound(AGENT)
		self.inbound(OUTSIDER, minutes=5)
		self.inbound(minutes=6)
		frappe.set_user(AGENT)
		everyone = self.save("Everyone", {"scope": "all"}, is_pinned=True)
		same = self.save("Everyone again", {"scope": "all"}, is_pinned=True)
		self.assertEqual(get_view_counts(), {everyone: 1, same: 1})


class TestInboxViewWatchers(InboxViewsTestCase):
	"""Users whose pinned view shows others' items hear of their changes, with no item data."""

	def pin(self, user, filters):
		frappe.set_user(user)
		self.save(f"{filters} {user}", filters, is_pinned=True)
		frappe.set_user("Administrator")

	def events(self, change) -> dict[str, list[dict]]:
		with patch("frappe.publish_realtime") as publish:
			change()
		events = {}
		for call in publish.call_args_list:
			if call.args[0] == "crm_inbox_update":
				events.setdefault(call.kwargs["user"], []).append(call.args[1])
		return events

	def test_everyone_watchers_hear_every_change(self):
		self.pin(MANAGER, {"scope": "all"})
		events = self.events(lambda: self.inbound(AGENT))
		self.assertEqual(events[MANAGER], [{"items": []}])
		self.assertIn("counts", events[AGENT][0])

	def test_unassigned_watchers_hear_only_unassigned_changes(self):
		self.pin(OUTSIDER, {"scope": "unassigned"})
		self.assertNotIn(OUTSIDER, self.events(lambda: self.inbound(AGENT)))
		self.assertEqual(self.events(lambda: self.inbound())[OUTSIDER], [{"items": []}])

	def test_teammate_watchers_hear_their_teammates_old_and_new_items(self):
		self.pin(MANAGER, {"scope": "user", "user": AGENT})
		self.assertNotIn(MANAGER, self.events(lambda: self.inbound(OUTSIDER)))
		lead = self.inbound(AGENT)
		assign_to("CRM Lead", lead, OUTSIDER)
		# the item leaves the teammate's list
		self.assertIn(MANAGER, self.events(lambda: unassign("CRM Lead", lead, AGENT)))

	def test_a_holder_gets_one_event_with_their_counts(self):
		self.pin(AGENT, {"scope": "all"})
		events = self.events(lambda: self.inbound(AGENT))
		self.assertEqual(len(events[AGENT]), 1)
		self.assertIn("counts", events[AGENT][0])

	def test_a_watcher_who_clears_an_unassigned_item_hears_it(self):
		# their own count of the view drops too; they hold no item, so nothing else tells them
		self.pin(MANAGER, {"scope": "all"})
		item = self.item(self.inbound(), None)
		frappe.set_user(MANAGER)
		self.assertEqual(self.events(lambda: mark_done([item]))[MANAGER], [{"items": []}])

	def test_own_scope_and_unpinned_views_hear_nothing_else(self):
		self.pin(OUTSIDER, {"scope": "me"})
		self.pin(OUTSIDER, {"channel": "Email"})
		frappe.set_user(MANAGER)
		self.save("Unpinned", {"scope": "all"})
		frappe.set_user("Administrator")
		events = self.events(lambda: self.inbound(AGENT))
		self.assertEqual(set(events), {AGENT})

	def test_a_teammate_view_of_oneself_gets_one_event(self):
		self.pin(AGENT, {"scope": "user", "user": AGENT})
		self.assertEqual(len(self.events(lambda: self.inbound(AGENT))[AGENT]), 1)

	def test_unmatched_rows_reach_no_watchers(self):
		self.pin(MANAGER, {"scope": "all"})
		events = self.events(lambda: notify({AGENT: ["row"]}, watchers=False))
		self.assertEqual(set(events), {AGENT})

	def test_a_bad_view_is_skipped_and_writes_go_on(self):
		self.pin(MANAGER, {"scope": "all"})
		for filters in ('{"scope": "user", "user": ["x"]}', "[1]", "not json"):
			frappe.get_doc(
				{
					"doctype": "CRM View Settings",
					"dt": ITEM,
					"label": filters,
					"user": OUTSIDER,
					"pinned": 1,
					"filters": filters,
				}
			).insert(ignore_permissions=True)
		self.assertEqual(get_shared_views(), [(MANAGER, "all", None)])
		self.assertIn(MANAGER, self.events(lambda: self.inbound(AGENT)))

	def test_saving_or_deleting_a_view_updates_the_cached_watchers(self):
		self.assertEqual(get_shared_views(), [])
		frappe.set_user(MANAGER)
		name = self.save("Everyone", {"scope": "all"}, is_pinned=True)
		self.assertEqual(get_shared_views(), [(MANAGER, "all", None)])
		save_view(doctype=ITEM, name=name, filters={"scope": "user", "user": AGENT})
		self.assertEqual(get_shared_views(), [(MANAGER, "user", AGENT)])
		save_view(doctype=ITEM, name=name, is_pinned=False)
		self.assertEqual(get_shared_views(), [])
		save_view(doctype=ITEM, name=name, is_pinned=True)
		delete_view(name)
		self.assertEqual(get_shared_views(), [])
