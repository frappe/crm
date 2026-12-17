# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

from unittest.mock import patch

import frappe
from frappe.core.doctype.user.test_user import test_user
from frappe.tests import IntegrationTestCase

from crm.automation import reference_flows
from crm.automation.reference_flows import assign_step, email_step


class TestReferenceFlows(IntegrationTestCase):
	def test_steps_name_people_by_user_id(self):
		with test_user(roles=["Sales User"], generated_id=True) as user:
			assign = frappe.parse_json(assign_step(1, "assign", user.email, "Call them")["params"])
			email = frappe.parse_json(
				email_step(2, "email", "CRM Lead Follow Up", sender=user.email)["params"]
			)

		self.assertEqual(assign["assign_to"], [user.name])
		self.assertEqual(email["sender"], user.name)

	def test_high_value_alerts_go_to_the_supervisors_user_id(self):
		with (
			test_user(roles=["Sales User"], generated_id=True) as supervisor,
			patch.object(reference_flows, "HOT_LEAD_OWNER", supervisor.email),
			patch.object(reference_flows, "QUALIFIED_OWNER", supervisor.email),
		):
			steps = reference_flows.high_value_deal_watch()["actions"]

		alerts = [
			frappe.parse_json(step["params"])["recipients"]
			for step in steps
			if step["step_key"] in ("alert_desk", "escalate")
		]
		self.assertEqual(alerts, [[supervisor.name], [supervisor.name]])

	def test_a_missing_user_stops_the_install(self):
		with self.assertRaisesRegex(frappe.ValidationError, "nobody@example.com"):
			assign_step(1, "assign", "nobody@example.com", "Call them")
