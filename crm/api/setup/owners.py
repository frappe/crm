from typing import Literal

import frappe

from crm.api.setup import lead_owners


@frappe.whitelist(methods=["POST"])
def save_lead_owner_rule(
	users: list[str], rule: Literal["Round Robin", "Load Balancing"] = "Round Robin"
) -> dict:
	"""Turn on the rule that gives new leads an owner, or turn it off.

	It is the Assignment Rule "New leads" on CRM Lead, for leads made with no owner. Returns
	name (null when no rule exists), rule, users and disabled.
	users: the CRM users who get new leads; empty turns the rule off (assign by hand).
	rule: Round Robin (take turns) or Load Balancing (fewest open leads first).
	"""
	return lead_owners.save_lead_owner_rule(users, rule)


@frappe.whitelist(methods=["POST"])
def assign_unowned_leads(users: list[str]) -> dict:
	"""Give open leads with no owner to these users in turn, oldest lead first.

	At most 500 leads a call. Returns assigned (how many now) and remaining (still with no
	owner; call again to go on).
	users: the CRM users to share the leads between.
	"""
	return lead_owners.assign_unowned_leads(users)
