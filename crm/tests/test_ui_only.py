import importlib
import pkgutil

import frappe
from frappe.tests import IntegrationTestCase

import crm.api
from crm.api.discovery import ui_only


def get_api_methods() -> list:
	"""Every whitelisted method in crm.api, after importing all its modules."""
	for module in pkgutil.walk_packages(crm.api.__path__, "crm.api."):
		importlib.import_module(module.name)
	return [fn for fn in frappe.whitelisted if fn.__module__.startswith("crm.api.")]


class TestUiOnly(IntegrationTestCase):
	def test_any_decorator_order_keeps_ui_only_and_read_only(self):
		def get_count(doctype: str) -> int:
			return 1

		orders = (
			lambda fn: frappe.whitelist(methods=["GET"])(ui_only(frappe.read_only()(fn))),
			lambda fn: frappe.whitelist(methods=["GET"])(frappe.read_only()(ui_only(fn))),
			lambda fn: ui_only(frappe.whitelist(methods=["GET"])(frappe.read_only()(fn))),
		)
		for decorate in orders:
			fn = decorate(get_count)
			self.addCleanup(frappe.whitelisted.discard, fn)
			self.addCleanup(frappe.allowed_http_methods_for_whitelisted_func.pop, fn, None)
			self.assertIn(fn, frappe.whitelisted)
			self.assertTrue(fn.ui_only)
			self.assertTrue(fn.read_only)
			self.assertEqual(fn("CRM Lead"), 1)

	def test_ui_only_on_every_ui_py_method_and_no_other(self):
		methods = get_api_methods()
		ui_methods = [fn for fn in methods if fn.__module__.endswith(".ui")]
		self.assertGreater(len(ui_methods), 40)
		for fn in methods:
			path = f"{fn.__module__}.{fn.__name__}"
			self.assertEqual(getattr(fn, "ui_only", False), fn.__module__.endswith(".ui"), path)
