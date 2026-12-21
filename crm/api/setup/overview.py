"""What setup has made so far, read back from the real records."""

import frappe

from crm.api.me import CRM_ALLOWED_ROLES
from crm.api.settings import web_forms
from crm.api.setup.choice_lists import LISTS, get_choice_lists, get_rows
from crm.api.setup.deal_stages import get_currency, get_deal_stages
from crm.api.setup.progress import SetupProgress
from crm.api.setup.website import get_suggested_website
from crm.demo.data import count_demo_records, get_demo_data_state
from crm.demo.users import demo_user_ids

ROWS_LIMIT = 50
OPEN_STATUS_TYPES = ("Open", "Ongoing", "On Hold")


def get_overview() -> dict:
	"""For System Managers only, so records are read without permission queries: a System Manager
	may lack the roles some doctypes ask for, such as Website Manager for Web Form."""
	return {
		**SetupProgress().as_dict(),
		"brand": get_brand(),
		"email_accounts": get_email_accounts(),
		"forms": get_forms(),
		"users": get_users(),
		"invitations": get_invitations(),
		"lead_owner_rules": get_lead_owner_rules(),
		"unowned_leads": count_unowned_leads(),
		"deal_stages": get_deal_stages(),
		"currency": get_currency(),
		**get_choice_lists(),
		"sample_data": get_demo_data_state(),
		"sample_records": count_demo_records(),
	}


def get_step_overview(step: str) -> dict:
	"""What setup has made for one step, with every step's status: a small part of `get_overview`."""
	parts = {
		"website": lambda: {"brand": get_brand(), "suggested_website": get_suggested_website()},
		"email": lambda: {"email_accounts": get_email_accounts()},
		"form": lambda: {"forms": get_forms()},
		"team": lambda: {"users": get_users(), "invitations": get_invitations()},
		"owners": lambda: {
			"users": get_users(),
			"lead_owner_rules": get_lead_owner_rules(),
			"unowned_leads": count_unowned_leads(),
		},
		"pipeline": lambda: {"deal_stages": get_deal_stages(), "currency": get_currency()},
		**{config.key: lambda config=config: {config.key: get_rows(config)} for config in LISTS},
	}
	part = parts.get(step)
	return {"setup_steps": SetupProgress().steps, **(part() if part else {})}


def get_brand() -> dict:
	fields = ("brand_name", "brand_logo", "favicon")
	return {field: frappe.db.get_single_value("FCRM Settings", field) for field in fields}


def get_email_accounts() -> list[dict]:
	return frappe.get_all(
		"Email Account",
		fields=["name", "email_id", "enable_incoming", "enable_outgoing", "create_lead_from_incoming_email"],
		order_by="creation asc",
		limit=ROWS_LIMIT,
	)


def get_forms() -> list[dict]:
	return frappe.get_all(
		"Web Form",
		filters={
			"module": web_forms.FORM_MODULE,
			"doc_type": ["in", web_forms.ALLOWED_DOCTYPES],
			"name": ["not in", web_forms.booking_page_forms() or [""]],
		},
		fields=["name", "title", "route", "doc_type", "crm_published as published"],
		order_by="creation asc",
		limit=ROWS_LIMIT,
	)


def get_users() -> list[dict]:
	"""The enabled users with a CRM role, each with their highest one. Sample data's users are left out."""
	rows = frappe.get_all(
		"Has Role",
		filters={"parenttype": "User", "role": ["in", CRM_ALLOWED_ROLES]},
		fields=["parent", "role"],
	)
	roles_by_user = {}
	for row in rows:
		roles_by_user.setdefault(row.parent, set()).add(row.role)
	users = frappe.get_all(
		"User",
		filters={
			"enabled": 1,
			"name": ["in", list(set(roles_by_user) - {"Administrator", *demo_user_ids().values()}) or [""]],
		},
		fields=["name", "full_name"],
		order_by="creation asc",
		limit=ROWS_LIMIT,
	)
	for user in users:
		user.role = next(role for role in CRM_ALLOWED_ROLES if role in roles_by_user[user.name])
	return users


def get_invitations() -> list[dict]:
	return frappe.get_all(
		"CRM Invitation",
		filters={"status": "Pending"},
		fields=["name", "email", "role", "lead_owner_rule"],
		order_by="creation asc",
		limit=ROWS_LIMIT,
	)


def get_lead_owner_rules() -> list[dict]:
	rules = frappe.get_all(
		"Assignment Rule",
		filters={"document_type": "CRM Lead"},
		fields=["name", "rule", "disabled"],
		order_by="priority desc",
		limit=ROWS_LIMIT,
	)
	users = frappe.get_all(
		"Assignment Rule User",
		filters={"parenttype": "Assignment Rule", "parent": ["in", [rule.name for rule in rules] or [""]]},
		fields=["parent", "user"],
		order_by="idx asc",
	)
	for rule in rules:
		rule.users = [row.user for row in users if row.parent == rule.name]
	return rules


def count_unowned_leads() -> int:
	"""Open leads with no owner: not converted, and a status that is not won or lost."""
	# TODO: use crm.api.setup.lead_owners.get_unowned_lead_filters once #4315 and this PR are merged
	statuses = frappe.get_all("CRM Lead Status", filters={"type": ("in", OPEN_STATUS_TYPES)}, pluck="name")
	filters = {"lead_owner": ("is", "not set"), "converted": 0, "status": ("in", statuses or [""])}
	return frappe.db.count("CRM Lead", filters)
