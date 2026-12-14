import builtins
import pkgutil

from frappe.tests import UnitTestCase

import crm.api


class TestApiModuleNames(UnitTestCase):
	def test_no_module_shadows_a_builtin(self):
		"""An imported submodule becomes a global of crm/api/__init__.py, so a module named `list` replaces the builtin there."""
		names = {module.name for module in pkgutil.iter_modules(crm.api.__path__)}
		self.assertEqual(names & set(dir(builtins)), set())
