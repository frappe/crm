import json

import frappe
from frappe import _

from crm.api.me import CRM_ALLOWED_ROLES

# setup keeps one rule; the Assignment Rules settings page shows and edits it like any other
LEAD_OWNER_RULE = "New leads"
# "Lead Owner is not set", in the condition editor's form: leads made with an owner keep theirs
NO_OWNER_CONDITION = [["lead_owner", "is", "not set"]]
WEEKDAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
OPEN_STATUS_TYPES = ("Open", "Ongoing", "On Hold")
# leads given owners per call; the rest wait for the next one
MAX_LEADS = 100


def save_lead_owner_rule(users: list[str], rule: str, invitees: list[str] | None = None) -> dict:
	"""Turn the setup rule on for `users`, or off when there are none. Its other settings stay.

	`invitees` join the rule when they accept their invitation; with no users yet, the rule
	stays off until the first one does.
	"""
	# the invitee picks are written without the rule's own check
	frappe.has_permission("Assignment Rule", "write", throw=True)
	invitees = list(dict.fromkeys(email.strip().lower() for email in invitees or []))
	exists = frappe.db.exists("Assignment Rule", LEAD_OWNER_RULE)
	if not users and not invitees and not exists:
		set_invitee_picks([], None)
		return {"name": None, "rule": rule, "users": [], "disabled": True, "invitees": []}
	doc = frappe.get_doc("Assignment Rule", LEAD_OWNER_RULE) if exists else new_rule()
	if doc.document_type != "CRM Lead":
		frappe.throw(_("The assignment rule {0} is not for leads").format(frappe.bold(LEAD_OWNER_RULE)))
	if users:
		check_crm_users(users)
	if users or invitees:
		# with invitees only, the rule waits empty: the first to accept turns it on
		doc.rule = rule
		doc.set("users", [{"user": user} for user in dict.fromkeys(users)])
	doc.disabled = 0 if users else 1
	doc.save() if exists else doc.insert()
	set_invitee_picks(invitees, doc.name)
	return {
		"name": doc.name,
		"rule": doc.rule,
		"users": [row.user for row in doc.users],
		"disabled": bool(doc.disabled),
		"invitees": invitees,
	}


def set_invitee_picks(invitees: list[str], rule: str | None):
	"""Point the invitees' pending invitations at the rule, and take it off every other one."""
	pending = frappe.get_all(
		"CRM Invitation", filters={"status": "Pending"}, fields=["name", "email", "lead_owner_rule"]
	)
	missing = set(invitees) - {row.email.lower() for row in pending}
	if missing:
		frappe.throw(_("These people have no pending invitation: {0}").format(", ".join(sorted(missing))))
	for row in pending:
		picked = rule if row.email.lower() in invitees else None
		if row.lead_owner_rule != picked:
			frappe.db.set_value("CRM Invitation", row.name, "lead_owner_rule", picked, update_modified=False)


def add_invitee_to_rule(rule: str, user: str):
	"""An invitee accepted: they join the rule. A rule that waited only on invitees turns on.

	A rule changed since to hand out by weight or field keeps its own people.
	"""
	if not frappe.db.exists("Assignment Rule", rule):
		return
	doc = frappe.get_doc("Assignment Rule", rule)
	if doc.rule not in ("Round Robin", "Load Balancing") or user in (row.user for row in doc.users):
		return
	if not doc.users:
		doc.disabled = 0
	doc.append("users", {"user": user})
	doc.save(ignore_permissions=True)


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

	Setting `lead_owner` lets the lead share and assign itself. A lead that fails to save
	(its email is the owner's, say) keeps no owner and is named in `failed`.
	"""
	if not users:
		frappe.throw(_("Pick at least one person"))
	check_crm_users(users)
	users = list(dict.fromkeys(users))
	filters = get_unowned_lead_filters()
	leads = frappe.get_list(
		"CRM Lead", filters=filters, pluck="name", order_by="creation asc", limit=MAX_LEADS
	)
	failed = [name for index, name in enumerate(leads) if not set_owner(name, users[index % len(users)])]
	return {
		"assigned": len(leads) - len(failed),
		"failed": failed,
		"remaining": count_leads(filters) - len(failed),
	}


def set_owner(lead: str, owner: str) -> bool:
	frappe.db.savepoint("set_lead_owner")
	try:
		doc = frappe.get_doc("CRM Lead", lead)
		doc.lead_owner = owner
		doc.save()
	except frappe.ValidationError:
		frappe.db.rollback(save_point="set_lead_owner")
		frappe.clear_messages()
		return False
	return True


def get_unowned_lead_filters() -> dict:
	"""Leads with no owner whose status is not won or lost."""
	statuses = frappe.get_all("CRM Lead Status", filters={"type": ("in", OPEN_STATUS_TYPES)}, pluck="name")
	return {"lead_owner": ("is", "not set"), "converted": 0, "status": ("in", statuses or [""])}


def count_leads(filters: dict) -> int:
	"""The leads the user can see that match the filters."""
	rows = frappe.get_list("CRM Lead", filters=filters, fields=[{"COUNT": "*", "as": "count"}])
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
