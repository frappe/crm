import os
import re

import frappe
from frappe import _

MAX_ITERATIONS = 10
SKILL_PATH = ("crm-setup", "SKILL.md")
# the frontmatter that opens a SKILL.md, as Flow's skill sync matches it
FRONTMATTER = re.compile(r"\A---[ \t]*\r?\n.*?\r?\n---[ \t]*(?:\r?\n|\Z)", re.DOTALL)


def get_agents() -> list:
	"""The `crm/setup` agent for the `flow_agents` hook. Flow exists only on Frappe develop, so it is
	imported here and a site without it still loads CRM."""
	from frappe.flow import Agent

	from crm.setup.draft_tool import ask_follow_up, draft_setup
	from crm.setup.tools import fill_piece, get_setup_status

	return [
		Agent(
			name="setup",
			description="Sets up Frappe CRM with the first admin on the /crm/setup page. It never writes a record.",
			instructions=get_instructions(),
			tools=[get_setup_status, fill_piece, ask_follow_up, draft_setup],
			max_iterations=MAX_ITERATIONS,
		)
	]


def get_instructions() -> str:
	"""The text of skills/crm-setup/SKILL.md, read at sync time so the skill has one source. It rides
	in the prompt instead of a load_skill call, so every request opens with the same prefix. Flow
	renders it with Jinja, so it holds no Jinja tags. Missing, Flow skips the agent and logs it."""
	path = os.path.join(frappe.get_app_source_path("crm", "skills"), *SKILL_PATH)
	try:
		with open(path, encoding="utf-8") as file:  # nosemgrep: frappe-security-file-traversal
			return FRONTMATTER.sub("", file.read(), count=1).strip()
	except OSError as e:
		frappe.throw(_("The crm/setup agent needs {0}: {1}").format(path, str(e)))
