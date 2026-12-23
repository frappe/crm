import os
from tempfile import TemporaryDirectory
from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from crm.api import system
from crm.tests.test_home import make_user
from crm.tests.test_record_api import AgentApiRules
from crm.www.crm import get_boot

SYSTEM_USER = "system.agent@example.com"


class TestSystemApiRules(AgentApiRules, IntegrationTestCase):
	api_module = system
	methods = frozenset({"get_build_version"})
	reads = frozenset({"get_build_version"})


class TestBuildVersion(IntegrationTestCase):
	def setUp(self):
		frappe.set_user(make_user(SYSTEM_USER, "Sales User"))
		folder = TemporaryDirectory()
		self.addCleanup(folder.cleanup)
		self.enterContext(patch.object(frappe.local, "sites_path", folder.name))
		self.assets_json = os.path.join(folder.name, "assets", "assets.json")

	def tearDown(self):
		frappe.set_user("Administrator")

	def write_build(self, mtime: int):
		os.makedirs(os.path.dirname(self.assets_json), exist_ok=True)
		with open(self.assets_json, "w") as f:
			f.write("{}")
		os.utime(self.assets_json, (mtime, mtime))

	def test_version_changes_with_a_new_build(self):
		self.write_build(1000)
		first = system.get_build_version()
		self.assertIsInstance(first, str)
		self.assertEqual(system.get_build_version(), first)

		self.write_build(2000)
		self.assertNotEqual(system.get_build_version(), first)

	def test_no_version_without_a_build(self):
		self.assertIsNone(system.get_build_version())


class TestBootBuildVersion(IntegrationTestCase):
	def test_boot_has_the_version_the_api_returns(self):
		self.assertEqual(get_boot()["build_version"], system.get_build_version())
