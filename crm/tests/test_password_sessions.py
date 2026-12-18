from unittest.mock import patch

import frappe
from frappe import sessions
from frappe.utils.password import check_password, update_password

from crm.api.user import change_password
from crm.tests import CRMTestCase


class TestPasswordSessions(CRMTestCase):
	def setUp(self):
		self.addCleanup(frappe.set_user, frappe.session.user)
		frappe.set_user("crm.user2@example.com")
		self.old_password = frappe.generate_hash(length=24)
		self.new_password = frappe.generate_hash(length=24) + "aB4!"
		update_password(frappe.session.user, self.old_password)

	def _add_session(self, sid):
		table = frappe.qb.DocType("Sessions")
		stored = sessions.hash_sid(sid) if hasattr(sessions, "hash_sid") else sid
		frappe.qb.into(table).columns(
			table.sessiondata, table.user, table.lastupdate, table.sid, table.status
		).insert("{}", frappe.session.user, frappe.utils.now(), stored, "Active").run()
		return stored

	def _session_ids(self):
		table = frappe.qb.DocType("Sessions")
		return (
			frappe.qb.from_(table).select(table.sid).where(table.user == frappe.session.user).run(pluck=True)
		)

	def _change_password(self, logout):
		settings = frappe.get_cached_doc("System Settings").as_dict()
		settings.logout_on_password_reset = logout
		with (
			patch.object(frappe.local, "system_settings", settings, create=True),
			patch.object(frappe.db, "commit"),
		):
			change_password(self.old_password, self.new_password)
		self.assertEqual(check_password(frappe.session.user, self.new_password), frappe.session.user)

	def test_password_change_respects_session_policy(self):
		with patch.dict(frappe.session, {"sid": frappe.generate_hash()}):
			current = self._add_session(frappe.session.sid)
			other = self._add_session(frappe.generate_hash())
			self._change_password(1)
			self.assertIn(current, self._session_ids())
			self.assertNotIn(other, self._session_ids())

	def test_other_session_stays_when_logout_disabled(self):
		other = self._add_session(frappe.generate_hash())
		self._change_password(0)
		self.assertIn(other, self._session_ids())
