import importlib
import json
import os
import sys
from unittest.mock import patch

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
from crm.setup.tools import fill_piece, get_setup_status
from crm.tests.test_home import AGENT as SALES_USER
from crm.tests.test_home import make_user

AGENT = "crm/setup"
HOOK = "crm.setup.agent.get_agents"
WRITE_TOOLS = {"create", "update", "delete", "call_api", "execute", "request_secret", "submit", "cancel"}
SKILL_PATH = os.path.join(
	os.path.dirname(setup_agent.__file__), "..", "..", "skills", "crm-setup", "SKILL.md"
)
FILL = {"step": "team", "values": {"invites": [{"email": "ravi@example.com", "role": "user"}]}}


class TestSetupAgent(IntegrationTestCase):
	def setUp(self):
		self.enterContext(patch.object(frappe.db, "commit"))  # a tool call commits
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

	def test_the_hook_syncs_an_enabled_agent_with_no_write_tools(self):
		sync_agents()

		doc = frappe.get_doc("Flow Agent", AGENT)
		self.assertEqual((doc.enabled, doc.is_system_generated), (1, 1))
		self.assertEqual([row.tool for row in doc.tools][:2], ["crm/get_setup_status", "crm/fill_piece"])
		self.assertFalse({row.tool.split("/")[1] for row in doc.tools} & WRITE_TOOLS)
		self.assertIn("Never write", doc.instructions)
		self.assertIn("password", doc.instructions)

	def test_the_instructions_hold_the_skill_text(self):
		"""#4339: the skill rides in the prompt, so no load_skill round trip, and no skill index."""
		sync_agents()

		doc = frappe.get_doc("Flow Agent", AGENT)
		with open(SKILL_PATH, encoding="utf-8") as file:
			skill = file.read()
		body = skill.split("\n---\n", 1)[1].strip()
		self.assertEqual(doc.instructions, body)
		self.assertNotIn("name: crm-setup", doc.instructions)
		self.assertNotIn("load_skill", doc.instructions)
		self.assertEqual(doc.skills, [])
		# Flow renders instructions with Jinja: a tag in SKILL.md would break every run
		self.assertEqual(doc.render_instructions(), doc.instructions)

	def test_the_agent_is_told_how_to_read_answers_and_when_not_to_fill(self):
		"""Found with a live model in #4313: it read an answer as a request for changes, and
		called fill_piece for questions and with empty values."""
		sync_agents()
		# the wording Flow wraps a typed answer in, which the agent is told to ignore for fill_piece
		redirect = json.loads(_redirect("{}"))
		flat = " ".join(setup_agent.get_instructions().split())
		self.assertIn(redirect["message"].rstrip("."), flat)
		self.assertIn(redirect["instruction"], flat)
		self.assertIn("user_feedback", flat)
		self.assertIn('{"filled": false, "message": "..."}', flat)
		# a piece that ended: CRM closes the call with cancel_pending, and says so itself
		self.assertIn("cancelled", flat)
		self.assertIn("never call `fill_piece` for it again", flat)
		self.assertIn("never ask", flat.lower())
		self.assertIn("empty values", flat)
		self.assertIn("text only", flat)
		self.assertIn("answer questions with text", fill_piece.description)
		self.assertIn("Never call it with empty values", " ".join(fill_piece.description.split()))
		self.assertIn("cancelled", fill_piece.description)

	def test_a_missing_skill_file_skips_the_agent_and_logs_it(self):
		frappe.db.delete("Flow Agent", AGENT)
		started = frappe.utils.now()

		with patch.object(setup_agent, "SKILL_PATH", ("crm-setup", "MISSING.md")):
			sync_agents()

		self.assertFalse(frappe.db.exists("Flow Agent", AGENT))
		logs = frappe.get_all(
			"Error Log", {"method": f"Flow Agents of {HOOK} skipped", "creation": [">=", started]}
		)
		self.assertEqual(len(logs), 1)

	def test_the_shipped_skill_is_valid_and_synced(self):
		self.assertEqual(load_skill(SKILL_PATH).name, "crm-setup")
		self.assertTrue(frappe.db.get_value("Flow Skill", "crm/crm-setup", "enabled"))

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
			[
				"website",
				"channels",
				"email",
				"form",
				"import",
				"team",
				"owners",
				"pipeline",
				"lead_statuses",
				"lead_sources",
				"lost_reasons",
			],
		)
		self.assertEqual(parameters["properties"]["path"]["enum"], ["no_website", "file", "upload"])
		self.assertEqual(parameters["required"], ["step", "values"])
		self.assertTrue(fill_piece.requires_confirmation)
		with self.assertRaises(ValueError):
			fill_piece(step="deal_stages", values={}, ctx=None)

	def test_get_setup_status_reads_crm_setup_status(self):
		sync_agents()
		session = new_session(AGENT, approval_mode="Ask")

		with patch(
			"crm.api.setup.status.get_setup_status", return_value={"setup_steps": {"website": "done"}}
		) as setup_status:
			reply = tool_callback(session_id=session.name, tool="crm__get_setup_status")

		self.assertFalse(reply["is_error"])
		self.assertIn('"website": "done"', reply["content"])
		setup_status.assert_called_once_with()

	def test_get_setup_status_reads_one_step(self):
		sync_agents()
		session = new_session(AGENT, approval_mode="Ask")

		reply = tool_callback(session_id=session.name, tool="crm__get_setup_status", args={"step": "team"})

		self.assertFalse(reply["is_error"])
		self.assertEqual(set(json.loads(reply["content"])), {"setup_steps", "users", "invitations"})
		reply = tool_callback(
			session_id=session.name, tool="crm__get_setup_status", args={"step": "channels"}
		)
		self.assertEqual(set(json.loads(reply["content"])), {"setup_steps"})
		reply = tool_callback(
			session_id=session.name, tool="crm__get_setup_status", args={"step": "pipeline"}
		)
		self.assertEqual(set(json.loads(reply["content"])), {"setup_steps", "deal_stages", "currency"})
		step = get_setup_status.parameters["properties"]["step"]
		self.assertNotIn("step", get_setup_status.parameters.get("required", []))
		self.assertIn("team", json.dumps(step))

	def test_get_setup_status_is_for_system_managers_only(self):
		sync_agents()
		make_user(SALES_USER, "Sales User")
		session = new_session(AGENT, approval_mode="Ask")
		frappe.db.set_value("Flow Session", session.name, "owner", SALES_USER)

		with patch("crm.api.setup.status.get_setup_status") as setup_status:
			reply = tool_callback(session_id=session.name, tool="crm__get_setup_status")

		self.assertTrue(reply["is_error"])
		setup_status.assert_not_called()

	def test_the_hook_module_loads_on_a_site_without_flow(self):
		with patch.dict(sys.modules, {"frappe.flow": None}):
			sys.modules.pop("crm.setup.agent", None)
			module = importlib.import_module("crm.setup.agent")
			self.assertEqual(module.MAX_ITERATIONS, 10)
			with self.assertRaises(ImportError):
				module.get_agents()
		self.assertEqual([agent.name for agent in setup_agent.get_agents()], [AGENT])
