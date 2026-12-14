import inspect
import warnings
from unittest.mock import patch

import frappe
from frappe.deprecation_dumpster import FrappeDeprecationWarning
from frappe.tests import IntegrationTestCase

from crm.api import deprecation, doc


class TestMovedTo(IntegrationTestCase):
	def setUp(self):
		frappe.set_user("Administrator")
		deprecation.logged_calls.discard((frappe.local.site, "crm.api.doc.sort_options"))

	def test_old_path_warns_at_the_call_site_and_logs_once(self):
		# Create Frappe's logger first, so assertLogs swaps out its file handlers.
		logger = frappe.logger("crm_deprecation").name
		with patch.object(frappe, "in_test", False), self.assertLogs(logger, "WARNING") as logs:
			with self.assertWarns(FrappeDeprecationWarning) as warning:
				doc.sort_options("CRM Lead")
			doc.sort_options("CRM Lead")

		self.assertEqual(warning.filename, __file__)
		self.assertEqual(len(logs.records), 1)
		self.assertIn("crm.api.doc.sort_options", logs.output[0])
		self.assertIn("crm.api.lists.ui.get_list_controls", logs.output[0])

	def test_old_path_is_quiet_in_tests(self):
		with warnings.catch_warnings(record=True) as caught:
			warnings.simplefilter("always")
			doc.sort_options("CRM Lead")
		self.assertFalse([w for w in caught if issubclass(w.category, FrappeDeprecationWarning)])

	def test_wrapper_copies_read_only_and_keeps_its_own_signature(self):
		def get_new_count(doctype: str) -> int:
			return 1

		def get_old_count(doctype: str, cached: bool = True):
			return get_new_count(doctype)

		new_fn = frappe.whitelist(methods=["GET"])(frappe.read_only()(get_new_count))
		old_fn = frappe.whitelist()(deprecation.moved_to(new_fn)(get_old_count))

		self.assertTrue(old_fn.read_only)
		self.assertEqual(old_fn.replaced_by, deprecation.get_path(new_fn))
		self.assertEqual(old_fn.__module__, __name__)
		self.assertEqual(list(inspect.signature(old_fn).parameters), ["doctype", "cached"])
		self.assertEqual(old_fn("CRM Lead"), 1)

	def test_replacement_must_be_whitelisted(self):
		def get_count(doctype: str) -> int:
			return 1

		with self.assertRaises(TypeError):
			deprecation.moved_to(get_count)

	def test_replacement_can_be_a_rest_route(self):
		def get_count(doctype: str) -> int:
			return 1

		route = "GET /api/v2/document/CRM Organization"
		old_fn = frappe.whitelist(methods=["GET"])(deprecation.moved_to(route)(get_count))

		self.assertEqual(old_fn.replaced_by, route)
		self.assertEqual(inspect.getdoc(old_fn), f"Deprecated: use {route}.")
		self.assertFalse(getattr(old_fn, "read_only", False))
		self.assertEqual(old_fn("CRM Lead"), 1)
		with self.assertRaises(ValueError):
			deprecation.moved_to("crm.api.session.get_organizations")
