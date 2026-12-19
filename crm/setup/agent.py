import os
import re

import frappe

MAX_ITERATIONS = 10
SKILL_PATH = ("..", "skills", "crm-setup", "SKILL.md")
# the frontmatter that opens a SKILL.md, as Flow's skill sync matches it
FRONTMATTER = re.compile(r"\A---[ \t]*\r?\n.*?\r?\n---[ \t]*(?:\r?\n|\Z)", re.DOTALL)


def get_agents() -> list:
	"""The `crm/setup` agent for the `flow_agents` hook. Flow exists only on Frappe develop, so it is
	imported here and a site without it still loads CRM."""
	from frappe.flow import Agent

	from crm.setup.tools import fill_piece, get_setup_status

	return [
		Agent(
			name="setup",
			description="Sets up Frappe CRM with the first admin on the /crm/setup page. It never writes.",
			instructions=get_instructions(),
			tools=[get_setup_status, fill_piece],
			max_iterations=MAX_ITERATIONS,
		)
	]


def get_instructions() -> str:
	"""The text of skills/crm-setup/SKILL.md, read at sync time so the skill has one source. It rides
	in the prompt instead of a load_skill call, so every request opens with the same prefix."""
	with open(os.path.join(frappe.get_app_path("crm"), *SKILL_PATH), encoding="utf-8") as file:
		return FRONTMATTER.sub("", file.read(), count=1).strip()
