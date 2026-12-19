import json

import frappe
from frappe import _

from crm.api.me import CRM_ALLOWED_ROLES

# setup keeps one rule; the Assignment Rules settings page shows and edits it like any other
LEAD_OWNER_RULE = "New leads"
# "Lead Owner is not set", in the condition editor's form: leads made with an owner keep theirs
NO_OWNER_CONDITION = [["lead_owner", "is", "not set"]]
WEEKDAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
UNOWNED_LEADS = {"lead_owner": ("is", "not set"), "converted": 0}
# leads given owners per call; the rest wait for the next one
MAX_LEADS = 500


def save_lead_owner_rule(users: list[str], rule: str) -> dict:
	"""Turn the setup rule on for `users`, or off when there are none. Its other settings stay."""
	exists = frappe.db.exists("Assignment Rule", LEAD_OWNER_RULE)
	if not users and not exists:
		return {"name": None, "rule": rule, "users": [], "disabled": True}
	doc = frappe.get_doc("Assignment Rule", LEAD_OWNER_RULE) if exists else new_rule()
	if users:
		check_crm_users(users)
		doc.rule = rule
		doc.set("users", [{"user": user} for user in dict.fromkeys(users)])
	doc.disabled = 0 if users else 1
	doc.save() if exists else doc.insert()
	return {
		"name": doc.name,
		"rule": doc.rule,
		"users": [row.user for row in doc.users],
		"disabled": bool(doc.disabled),
	}


def new_rule():
	return frappe.get_doc(
		{
			"doctype": "Assignment Rule",
			"__newname": LEAD_OWNER_RULE,
			"document_type": "CRM Lead",
			"description": _("Gives each new lead with no owner to the next person in the rule."),
			"priority": 1,
			"assign_condition": "not lead_owner",
			"assign_condition_json": json.dumps(NO_OWNER_CONDITION),
			"assignment_days": [{"day": day} for day in WEEKDAYS],
		}
	)


def assign_unowned_leads(users: list[str]) -> dict:
	"""Give open leads with no owner to `users` in turn, oldest first.

	Setting `lead_owner` lets the lead share and assign itself.
	"""
	if not users:
		frappe.throw(_("Pick at least one person"))
	check_crm_users(users)
	users = list(dict.fromkeys(users))
	leads = frappe.get_list(
		"CRM Lead", filters=UNOWNED_LEADS, pluck="name", order_by="creation asc", limit=MAX_LEADS
	)
	for index, name in enumerate(leads):
		lead = frappe.get_doc("CRM Lead", name)
		lead.lead_owner = users[index % len(users)]
		lead.save()
	return {"assigned": len(leads), "remaining": count_unowned_leads()}


def count_unowned_leads() -> int:
	"""The open leads with no owner that the user can see."""
	rows = frappe.get_list("CRM Lead", filters=UNOWNED_LEADS, fields=[{"COUNT": "*", "as": "count"}])
	return rows[0].count if rows else 0


def check_crm_users(users: list[str]):
	"""Every user is enabled and has a CRM role; a pending invitation is not a user yet."""
	found = set(
		frappe.get_all(
			"Has Role",
			filters={"parenttype": "User", "parent": ("in", users), "role": ("in", CRM_ALLOWED_ROLES)},
			pluck="parent",
		)
	)
	enabled = set(frappe.get_all("User", filters={"name": ("in", list(found)), "enabled": 1}, pluck="name"))
	missing = [user for user in users if user not in enabled]
	if missing:
		frappe.throw(_("These people are not CRM users yet: {0}").format(", ".join(missing)))
