# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

from crm.tests import CRMTestCase
from crm.utils.form_conditions import is_plain_condition


class TestFormConditions(CRMTestCase):
	def test_plain_conditions(self):
		for condition in (
			None,
			"",
			"website",
			"eval:doc.a",
			"eval: !doc.a",
			'eval:doc.country == "India" && (doc.n >= 2 || doc["b"] != null)',
		):
			self.assertTrue(is_plain_condition(condition), condition)
		for condition in (
			"eval:",
			"eval:doc.a, alert(1)",
			"eval:doc.a; alert(1)",
			"eval:doc.a // x",
			"eval:doc[alert(1)]",
			"eval:doc.a || alert`1`",
			"eval:doc.a ? 1 : 2",
			"eval:false && alert(1)",
			"eval:" + "(" * 5000,
			" eval:doc.a",
			{"a": 1},
		):
			self.assertFalse(is_plain_condition(condition), str(condition)[:40])
