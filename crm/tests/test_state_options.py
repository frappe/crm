# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import sys
from types import ModuleType
from unittest.mock import patch

import frappe
from frappe.tests import UnitTestCase

from crm.www.crm import get_boot, get_currency_info, get_state_options


def _fake_india_compliance(states: dict) -> dict:
	"""Build a fake `india_compliance.gst_india.constants` module tree for sys.modules.

	`from india_compliance.gst_india.constants import INDIAN_STATES` imports each parent
	package, so all three levels must be present.
	"""
	root = ModuleType("india_compliance")
	gst = ModuleType("india_compliance.gst_india")
	constants = ModuleType("india_compliance.gst_india.constants")
	constants.INDIAN_STATES = states
	return {
		"india_compliance": root,
		"india_compliance.gst_india": gst,
		"india_compliance.gst_india.constants": constants,
	}


class TestGetStateOptions(UnitTestCase):
	def test_returns_a_dict(self):
		# Never raises; always a dict regardless of what's installed.
		self.assertIsInstance(get_state_options(), dict)

	def test_empty_without_india_compliance(self):
		with patch("crm.www.crm.get_installed_apps", return_value=["frappe", "crm"]):
			self.assertEqual(get_state_options(), {})

	def test_resilient_when_get_installed_apps_raises(self):
		# The v15 boot-context concern: get_installed_apps blowing up must NOT break boot.
		with patch("crm.www.crm.get_installed_apps", side_effect=Exception("boot context")):
			self.assertEqual(get_state_options(), {})

	def test_resilient_when_import_fails(self):
		# App reported installed but the constant import fails (e.g. version mismatch).
		# Inject a constants module lacking INDIAN_STATES so the import fails deterministically,
		# regardless of whether india_compliance is actually importable in this environment.
		broken = _fake_india_compliance({})
		del broken["india_compliance.gst_india.constants"].INDIAN_STATES
		with (
			patch("crm.www.crm.get_installed_apps", return_value=["frappe", "crm", "india_compliance"]),
			patch.dict(sys.modules, broken),
		):
			self.assertEqual(get_state_options(), {})

	def test_returns_states_when_app_installed(self):
		states = {"Goa": "30", "Kerala": "32", "Punjab": "03"}
		with (
			patch(
				"crm.www.crm.get_installed_apps",
				return_value=["frappe", "crm", "india_compliance"],
			),
			patch.dict(sys.modules, _fake_india_compliance(states)),
		):
			result = get_state_options()
		self.assertEqual(list(result.keys()), ["India"])
		self.assertEqual(result["India"], ["Goa", "Kerala", "Punjab"])


class TestGetBoot(UnitTestCase):
	def test_boot_includes_state_options_and_does_not_raise(self):
		boot = get_boot()
		self.assertIn("state_options", boot)
		self.assertIsInstance(boot["state_options"], dict)

	def test_boot_degrades_when_state_lookup_fails(self):
		# The v15 boot-context concern: if the state lookup misbehaves, get_boot must still
		# succeed and state_options must be an empty map (never break page load). Patch only
		# the binding used by get_state_options — patching frappe.get_installed_apps globally
		# would break unrelated earlier boot steps (get_translated_doctypes resolves hooks via
		# get_installed_apps), which is what made this test fail in CI.
		with patch("crm.www.crm.get_installed_apps", side_effect=Exception("boot context")):
			boot = get_boot()
		self.assertEqual(boot["state_options"], {})

	def test_boot_reports_no_insights_when_app_lookup_fails(self):
		with patch("crm.www.crm.get_installed_apps", side_effect=Exception("boot context")):
			boot = get_boot()
		self.assertFalse(boot["is_insights_installed"])


class TestGetCurrencyInfo(UnitTestCase):
	def test_maps_symbol_side_and_number_format(self):
		rows = [
			frappe._dict(name="PLN", symbol="zł", symbol_on_right=1, number_format="# ###,##"),
			frappe._dict(name="USD", symbol="$", symbol_on_right=0, number_format=None),
			frappe._dict(name="XXX", symbol=None, symbol_on_right=None, number_format=None),
		]
		with (
			patch("crm.www.crm.frappe.get_system_settings", return_value=1),
			patch("crm.www.crm.frappe.get_all", return_value=rows) as get_all,
		):
			info = get_currency_info()
		self.assertEqual(
			info,
			{
				"PLN": {"symbol": "zł", "symbol_on_right": 1, "number_format": "# ###,##"},
				"USD": {"symbol": "$", "symbol_on_right": 0, "number_format": ""},
				"XXX": {"symbol": "", "symbol_on_right": 0, "number_format": ""},
			},
		)
		# only enabled currencies are sent with the page
		self.assertEqual(get_all.call_args.kwargs["filters"], {"enabled": 1})

	def test_number_format_is_not_sent_unless_the_site_uses_it(self):
		# Like the desk: the Currency's number format only applies with the system setting.
		rows = [frappe._dict(name="PLN", symbol="zł", symbol_on_right=1, number_format="# ###,##")]
		with (
			patch("crm.www.crm.frappe.get_system_settings", return_value=0),
			patch("crm.www.crm.frappe.get_all", return_value=rows),
		):
			info = get_currency_info()
		self.assertEqual(info["PLN"], {"symbol": "zł", "symbol_on_right": 1, "number_format": ""})

	def test_boot_carries_currency_info(self):
		with patch("crm.www.crm.get_currency_info", return_value={"PLN": {}}):
			self.assertEqual(get_boot()["currency_info"], {"PLN": {}})

	def test_resilient_when_the_lookup_raises(self):
		# It runs inside get_boot: a failure must degrade to "no info", never break the page.
		with patch("crm.www.crm.frappe.get_all", side_effect=Exception("db gone")):
			self.assertEqual(get_currency_info(), {})
