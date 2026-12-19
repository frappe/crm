import importlib
import json
import os
import sys
from unittest.mock import MagicMock, patch

import frappe
from flow_harness.agent.loop import _redirect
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
from crm.tests.test_home import AGENT as SALES_USER
from crm.tests.test_home import make_user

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
		frappe.clear_document_cache("Flow Settings", "Flow Settings")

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

	def test_the_agent_is_told_how_to_read_outcomes_and_when_not_to_fill(self):
		"""Found with a live model in #4313: it read a saved outcome as a request for changes, and
		called fill_piece for questions and with empty values."""
		sync_agents()
		skill = frappe.db.get_value("Flow Skill", "crm/crm-setup", "instructions")
		# the wording Flow wraps an answer in, which the agent is told to ignore for fill_piece
		redirect = json.loads(_redirect("{}"))
		for text in (setup_agent.INSTRUCTIONS, skill):
			flat = " ".join(text.split())
			self.assertIn(redirect["message"].rstrip("."), flat)
			self.assertIn(redirect["instruction"], flat)
			self.assertIn("user_feedback", flat)
			self.assertIn('{"filled": true, "saved": {...}}', flat)
			self.assertIn('{"filled": false, "message": "..."}', flat)
			# the other answers setupAgent.js's getOutcome sends
			self.assertIn('{"filled": false, "skipped": true, "next": "..."}', flat)
			self.assertIn('{"filled": false, "kept": true, "next": "..."}', flat)
			self.assertIn('{"filled": false, "reason": "..."}', flat)
			self.assertIn("Do not retry", flat)
			self.assertIn("never ask", flat.lower())
			self.assertIn("empty values", flat)
			self.assertIn("text only", flat)
		self.assertIn("answer questions with text", fill_piece.description)
		self.assertIn("Never call it with empty values", fill_piece.description)
		description = " ".join(fill_piece.description.split())
		for answer in ('"skipped": true', '"kept": true', '"reason": "..."'):
			self.assertIn(answer, description)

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
			["website", "channels", "email", "form", "import", "team", "owners", "pipeline"],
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

	def test_get_setup_status_is_for_system_managers_only(self):
		sync_agents()
		make_user(SALES_USER, "Sales User")
		session = new_session(AGENT, approval_mode="Ask")
		frappe.db.set_value("Flow Session", session.name, "owner", SALES_USER)
		setup = MagicMock()

		with patch.dict("sys.modules", {"crm.api.setup": setup}):
			reply = tool_callback(session_id=session.name, tool="crm__get_setup_status")

		self.assertTrue(reply["is_error"])
		setup.get_setup_status.assert_not_called()

	def test_the_hook_module_loads_on_a_site_without_flow(self):
		with patch.dict(sys.modules, {"frappe.flow": None}):
			sys.modules.pop("crm.setup.agent", None)
			module = importlib.import_module("crm.setup.agent")
			self.assertEqual(module.SKILL, "crm/crm-setup")
			with self.assertRaises(ImportError):
				module.get_agents()
		self.assertEqual([agent.name for agent in setup_agent.get_agents()], [AGENT])
