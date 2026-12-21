import json

import frappe
from frappe.flow.daemon.callback import tool_callback
from frappe.flow.lib.agent import sync_agents
from frappe.flow.lib.session import new_session
from frappe.tests import IntegrationTestCase

from crm.api.setup.draft import get_setup_draft, save_setup_draft
from crm.setup import agent as setup_agent
from crm.setup.draft_tool import draft_setup
from crm.tests import test_setup_agent
from crm.tests.test_home import make_user
from crm.tests.test_setup_agent import AGENT
from crm.tests.test_setup_draft_api import PARTS, SALES_MANAGER

FOLLOW_UPS = [
	{
		"question": "Which is closest to how a deal goes?",
		"choices": ["Enquiry → Quote → Won", "Tender → Bid → Award"],
		"answer": "Enquiry → Quote → Won",
	},
	{"question": "Who works on the leads?", "choices": ["Just me", "A small team"], "skipped": True},
]
DRAFT = {name: {key: value for key, value in part.items() if key != "edited"} for name, part in PARTS.items()}
QUESTION = {
	"question": "Which orders need a credit check?",
	"choices": ["Every order", "Only new customers"],
	"number": 1,
	"total": 2,
}
RECORDS = ("CRM Lead Source", "CRM Deal Status", "CRM Invitation", "Web Form", "Assignment Rule")


class TestSetupDraftTool(IntegrationTestCase):
	# the module, not the class, is imported: a class import would run its tests here too
	setUp = test_setup_agent.TestSetupAgent.setUp

	def tearDown(self):
		frappe.set_user("Administrator")
		test_setup_agent.TestSetupAgent.tearDown(self)

	def call(self, tool: str, args: dict, **kwargs) -> dict:
		sync_agents()
		session = new_session(AGENT, approval_mode="Ask")
		frappe.db.set_single_value("FCRM Settings", {"setup_completed": 0, "setup_draft": None})
		save_setup_draft("We sell pumps to factories.")
		return tool_callback(session_id=session.name, tool=f"crm__{tool}", args=args, **kwargs)

	def test_the_agent_has_the_describe_first_tools(self):
		sync_agents()
		tools = [row.tool for row in frappe.get_doc("Flow Agent", AGENT).tools]
		self.assertEqual(tools[2:], ["crm/ask_follow_up", "crm/draft_setup"])
		flat = " ".join(setup_agent.get_instructions().split())
		for words in ("Context: describe-first", "at most 3", "`draft_setup`", "never guess an email"):
			self.assertIn(words, flat)

	def test_draft_setup_saves_only_the_draft(self):
		counts = {doctype: frappe.db.count(doctype) for doctype in RECORDS}

		reply = self.call("draft_setup", {"parts": DRAFT, "follow_ups": FOLLOW_UPS})

		self.assertFalse(reply["is_error"], reply["content"])
		result = json.loads(reply["content"])
		self.assertEqual(result["drafted"], list(PARTS))
		self.assertEqual(result["kept"], [])
		self.assertEqual(
			result["guesses"], {"website_form": ["title"], "currency": ["currency"], "lead_owners": ["rule"]}
		)
		saved = get_setup_draft()
		self.assertEqual(
			saved["parts"]["lead_sources"]["values"]["sources"], ["Email", "IndiaMART", "Dealer"]
		)
		self.assertEqual([row.get("skipped", False) for row in saved["follow_ups"]], [False, True])
		self.assertEqual({doctype: frappe.db.count(doctype) for doctype in RECORDS}, counts)

	def test_no_draft_before_the_description(self):
		frappe.db.set_single_value("FCRM Settings", {"setup_completed": 0, "setup_draft": None})
		with self.assertRaisesRegex(frappe.ValidationError, "No description yet"):
			draft_setup.func(parts=DRAFT, ctx=None)

	def test_a_part_the_person_edited_is_kept(self):
		self.call("draft_setup", {"parts": {}})
		edited = {"values": {"stages": [{"label": "Visit"}]}, "guesses": [], "edited": True}
		save_setup_draft(parts={"deal_stages": edited})

		reply = tool_callback(
			session_id=new_session(AGENT, approval_mode="Ask").name,
			tool="crm__draft_setup",
			args={"parts": {"deal_stages": DRAFT["deal_stages"], "currency": DRAFT["currency"]}},
		)

		result = json.loads(reply["content"])
		self.assertEqual((result["drafted"], result["kept"]), (["currency"], ["deal_stages"]))
		self.assertEqual(get_setup_draft()["parts"]["deal_stages"], edited)

	def test_flow_never_marks_a_part_edited(self):
		self.call("draft_setup", {"parts": {"currency": {**DRAFT["currency"], "edited": True}}})
		self.assertFalse(get_setup_draft()["parts"]["currency"]["edited"])

	def test_an_empty_part_removes_the_drafted_one(self):
		"""The person said two people work the leads, then "just me": the two must not stay."""
		self.call("draft_setup", {"parts": {"lead_owners": DRAFT["lead_owners"]}})
		owners = {"values": {"rule": "Round Robin", "users": []}, "guesses": ["rule"]}

		reply = tool_callback(
			session_id=new_session(AGENT, approval_mode="Ask").name,
			tool="crm__draft_setup",
			args={"parts": {"currency": DRAFT["currency"], "lead_owners": owners}},
		)

		result = json.loads(reply["content"])
		self.assertEqual((result["drafted"], result["removed_empty"]), (["currency"], ["lead_owners"]))
		self.assertNotIn("lead_owners", get_setup_draft()["parts"])

	def test_no_draft_once_setup_is_complete(self):
		frappe.db.set_single_value("FCRM Settings", "setup_completed", 1)
		with self.assertRaisesRegex(frappe.ValidationError, "already complete"):
			draft_setup.func(parts=DRAFT, ctx=None)

	def test_a_part_the_draft_has_no_place_for_is_left_out(self):
		statuses = {"values": {"lead_statuses": ["New"]}, "guesses": []}

		reply = self.call(
			"draft_setup", {"parts": {"currency": DRAFT["currency"], "lead_statuses": statuses}}
		)

		result = json.loads(reply["content"])
		self.assertEqual((result["drafted"], result["not_drafted"]), (["currency"], ["lead_statuses"]))

	def test_a_value_that_does_not_fit_saves_nothing(self):
		bad = {"values": {"invites": [{"email": "arjun at example", "role": "Sales User"}]}}

		reply = self.call("draft_setup", {"parts": {"brand": DRAFT["brand"], "team_invites": bad}})

		self.assertTrue(reply["is_error"])
		self.assertIn("team_invites", reply["content"])
		self.assertEqual(get_setup_draft()["parts"], {})

	def test_only_a_system_manager_drafts(self):
		frappe.set_user(make_user(SALES_MANAGER, "Sales Manager"))
		with self.assertRaises(frappe.PermissionError):
			draft_setup.func(parts=DRAFT, ctx=None)

	def test_draft_setup_asks_once_and_any_reviewer_may_approve(self):
		reply = self.call("draft_setup", {"parts": DRAFT}, mode="confirm")
		self.assertNotIn("needs_user", reply)
		self.assertIn("lead_sources", reply["prompt"])
		odd = self.call("draft_setup", {"parts": None}, mode="confirm")
		self.assertIn("prompt", odd)

	def test_a_follow_up_is_a_card_only_the_person_answers(self):
		reply = self.call("ask_follow_up", QUESTION, mode="confirm")

		self.assertTrue(reply["needs_user"])
		self.assertIn("credit check", reply["prompt"])
		self.assertIn("- Only new customers", reply["prompt"])
		odd = self.call("ask_follow_up", {"choices": None}, mode="confirm")
		self.assertTrue(odd["needs_user"])
		approved = self.call("ask_follow_up", QUESTION)
		self.assertIn('"answered": false', approved["content"])
		self.assertEqual(get_setup_draft()["follow_ups"], [])
