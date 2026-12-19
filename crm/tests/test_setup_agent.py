import os
from unittest.mock import MagicMock, patch

import frappe
from flow_harness.session.skills import load_skill
from frappe.flow.daemon.callback import tool_callback
from frappe.flow.daemon.client import DaemonClient
from frappe.flow.doctype.flow_skill.flow_skill import sync_skills
from frappe.flow.lib.agent import sync_agents
from frappe.flow.lib.session import new_session
from frappe.flow.tests.test_fake_daemon import FakeDaemon
from frappe.flow.tools.builtins import sync_builtin_tools
from frappe.tests import IntegrationTestCase

from crm.setup import agent as setup_agent
from crm.setup.tools import fill_piece

AGENT = "crm/setup"
WRITE_TOOLS = {"create", "update", "delete", "call_api", "execute", "request_secret", "submit", "cancel"}
FILL = {"step": "team", "values": {"invites": [{"email": "ravi@example.com", "role": "user"}]}}


class TestSetupAgent(IntegrationTestCase):
	def setUp(self):
		sync_builtin_tools()
		sync_skills()
		self.enterContext(patch.dict(frappe.local.conf, {"flow_server_secret": "site-token"}))
		self.enterContext(patch("frappe.flow.lib.model.resolve_provider_credentials", return_value={}))
		self.daemon = FakeDaemon()
		self.enterContext(patch.object(DaemonClient, "for_site", return_value=self.daemon))
		model = frappe.get_doc(
			{
				"doctype": "Flow Model",
				"title": "Setup Test Model",
				"model_id": "openai/gpt-4o-mini",
				"enabled": 1,
			}
		).insert()
		frappe.db.set_single_value("Flow Settings", "default_model", model.name)

	def tearDown(self):
		frappe.db.rollback()

	def test_the_hook_syncs_an_enabled_agent_with_the_skill_and_no_write_tools(self):
		sync_agents()

		doc = frappe.get_doc("Flow Agent", AGENT)
		self.assertEqual((doc.enabled, doc.is_system_generated, doc.public), (1, 1, 0))
		self.assertEqual(
			[row.tool for row in doc.tools],
			["frappe/load_skill", "crm/get_setup_status", "frappe/describe", "crm/fill_piece"],
		)
		self.assertFalse({row.tool.split("/")[1] for row in doc.tools} & WRITE_TOOLS)
		self.assertEqual([row.skill for row in doc.skills], ["crm/crm-setup"])
		self.assertIn("Never write", doc.instructions)
		self.assertIn("password", doc.instructions)

	def test_the_shipped_skill_is_valid_and_synced(self):
		path = os.path.join(frappe.get_app_source_path("crm"), "skills", "crm-setup", "SKILL.md")
		self.assertTrue(os.path.exists(path))
		self.assertEqual(load_skill(path).name, "crm-setup")
		self.assertTrue(frappe.db.get_value("Flow Skill", "crm/crm-setup", "enabled"))

	def test_a_missing_skill_keeps_the_agent_and_logs_it(self):
		frappe.db.delete("Flow Agent Skill", {"skill": "crm/crm-setup"})
		frappe.db.delete("Flow Skill", "crm/crm-setup")
		started = frappe.utils.now()

		sync_agents()

		self.assertTrue(frappe.db.get_value("Flow Agent", AGENT, "enabled"))
		self.assertEqual(frappe.get_doc("Flow Agent", AGENT).skills, [])
		logs = frappe.get_all(
			"Error Log", {"method": "Flow skill crm/crm-setup missing", "creation": [">=", started]}
		)
		self.assertEqual(len(logs), 1)

	def test_fill_piece_shows_a_card_only_the_user_can_answer(self):
		sync_agents()
		session = new_session(AGENT, approval_mode="Ask")

		reply = tool_callback(session_id=session.name, tool="crm__fill_piece", args=FILL, mode="confirm")

		self.assertTrue(reply["needs_user"])
		self.assertIn("team", reply["prompt"])
		# a card that the harness cannot build loses needs_user, so odd args must not fail it
		odd = tool_callback(
			session_id=session.name, tool="crm__fill_piece", args={"values": None}, mode="confirm"
		)
		self.assertTrue(odd["needs_user"])

	def test_fill_piece_saves_nothing_even_when_approved(self):
		sync_agents()
		session = new_session(AGENT, approval_mode="Ask")
		users = frappe.db.count("User")
		invitations = frappe.db.count("CRM Invitation")

		reply = tool_callback(session_id=session.name, tool="crm__fill_piece", args=FILL)

		self.assertFalse(reply["is_error"])
		self.assertIn('"filled": false', reply["content"])
		self.assertEqual((frappe.db.count("User"), frappe.db.count("CRM Invitation")), (users, invitations))

	def test_fill_piece_takes_only_the_agreed_steps_and_paths(self):
		parameters = fill_piece.parameters
		self.assertEqual(
			parameters["properties"]["step"]["enum"],
			["website", "channels", "email", "form", "import", "team", "owners"],
		)
		self.assertEqual(parameters["properties"]["path"]["enum"], ["no_website", "file", "upload"])
		self.assertEqual(parameters["required"], ["step", "values"])
		self.assertTrue(fill_piece.requires_confirmation)
		with self.assertRaises(ValueError):
			fill_piece(step="deal_stages", values={}, ctx=None)

	def test_get_setup_status_reads_crm_setup_status(self):
		sync_agents()
		session = new_session(AGENT, approval_mode="Ask")
		setup = MagicMock()
		setup.get_setup_status.return_value = {"steps": {"website": "done"}}

		with patch.dict("sys.modules", {"crm.api.setup": setup}):
			reply = tool_callback(session_id=session.name, tool="crm__get_setup_status")

		self.assertFalse(reply["is_error"])
		self.assertIn('"website": "done"', reply["content"])
		setup.get_setup_status.assert_called_once_with()

	def test_get_agents_imports_flow_only_when_called(self):
		# a site without Flow can still import the hook's module
		self.assertNotIn("Agent", vars(setup_agent))
		self.assertEqual([agent.name for agent in setup_agent.get_agents()], [AGENT])
