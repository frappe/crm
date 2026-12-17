from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import add_to_date, get_datetime

from crm.automation import events
from crm.automation.events import OVERDUE_SWEEP_KEY, _sweep_start, emit_overdue_tasks

UNTIL = "2026-01-02 10:00:00"


class TestOverdueSweep(IntegrationTestCase):
	def setUp(self):
		frappe.cache.delete_value(OVERDUE_SWEEP_KEY)

	def tearDown(self):
		frappe.cache.delete_value(OVERDUE_SWEEP_KEY)

	def test_sweep_does_not_clear_site_cache(self):
		with (
			patch.object(events, "_enabled", return_value=True),
			patch("frappe.clear_cache") as clear_cache,
		):
			emit_overdue_tasks()
		clear_cache.assert_not_called()
		self.assertIsNone(frappe.db.get_default(OVERDUE_SWEEP_KEY))
		self.assertTrue(frappe.cache.get_value(OVERDUE_SWEEP_KEY))

	def test_resumes_from_last_sweep(self):
		last = add_to_date(UNTIL, hours=-3)
		frappe.cache.set_value(OVERDUE_SWEEP_KEY, str(last))
		self.assertEqual(_sweep_start(UNTIL), get_datetime(last))

	def test_lost_marker_falls_back_to_one_hour(self):
		self.assertEqual(get_datetime(_sweep_start(UNTIL)), get_datetime(add_to_date(UNTIL, hours=-1)))

	def test_lookback_is_capped(self):
		frappe.cache.set_value(OVERDUE_SWEEP_KEY, str(add_to_date(UNTIL, days=-30)))
		self.assertEqual(_sweep_start(UNTIL), get_datetime(add_to_date(UNTIL, hours=-24)))
