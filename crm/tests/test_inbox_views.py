import frappe

from crm.api.inbox import get_items, get_view_counts
from crm.api.lists import save_view, set_default_view
from crm.api.lists.views import get_views
from crm.tests.test_home import AGENT, MANAGER
from crm.tests.test_inbox import ITEM
from crm.tests.test_inbox_api import OUTSIDER, InboxApiTestCase


class TestInboxViews(InboxApiTestCase):
	def setUp(self):
		super().setUp()
		frappe.db.delete("CRM View Settings", {"dt": ITEM})

	def save(self, label, filters, **kwargs) -> str:
		# the counts are keyed by the name as text, as the sidebar's links are
		return str(save_view(doctype=ITEM, label=label, filters=filters, **kwargs)["name"])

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
