import math
from datetime import timedelta

import frappe
from frappe.utils import now_datetime

from crm.demo.utils import build_full_names, insert_communication, resolve_owners
from crm.fcrm.doctype.crm_task.rules import TaskDue


def create_home_signals(lead_names, deal_names, demo_users):
	"""Seed what Home surfaces today: replies waiting, follow-ups due, a new lead and today's calls."""
	session_user, owner_1, owner_2, owner_3 = resolve_owners(demo_users)
	records = _records(lead_names, deal_names)
	new_leads = _create_new_leads(session_user, owner_1)
	return {
		"communications": _create_inbound_emails(records, session_user, owner_2),
		"tasks": _create_follow_ups(records, session_user, owner_1, owner_3),
		"events": _create_meetings(records, session_user, owner_1, owner_2),
		"leads": new_leads,
	}


def _records(lead_names, deal_names):
	acme, techstart, pivottech, scaleup = (deal_names[i] for i in (0, 1, 2, 3))
	return {
		"acme": ("CRM Deal", acme),
		"techstart": ("CRM Deal", techstart),
		"pivottech": ("CRM Deal", pivottech),
		"scaleup": ("CRM Deal", scaleup),
		"globex": ("CRM Lead", lead_names[1]),
		"datasync": ("CRM Lead", lead_names[5]),
		"nextwave": ("CRM Lead", lead_names[6]),
	}


def _create_inbound_emails(records, session_user, owner_2):
	full_names = build_full_names(session_user)
	now = now_datetime()
	emails = [
		(
			"acme",
			"Alice Johnson",
			"alice.johnson@example.com",
			session_user,
			timedelta(hours=3),
			"Re: Sandbox access details",
			"<p>Security needs a quick review first. Could you send your SOC 2 report and DPA today?</p><p>Alice</p>",
		),
		(
			"scaleup",
			"Iris Chen",
			"iris.chen@example.com",
			session_user,
			timedelta(hours=20),
			"Pricing for 40 seats?",
			"<p>We are ready to move past the trial. What would 40 seats with SSO cost?</p><p>Iris</p>",
		),
		(
			"pivottech",
			"Henry Adams",
			"henry.adams@example.com",
			owner_2,
			timedelta(days=3),
			"Contract redlines",
			"<p>Legal sent two redlines on the liability clause. Can we resolve them this week?</p><p>Henry</p>",
		),
		(
			"datasync",
			"Frank Turner",
			"frank.turner@example.com",
			owner_2,
			timedelta(days=4),
			"Re: Integration questions",
			"<p>Does the API support bulk updates? We sync about 20k records a night.</p><p>Frank</p>",
		),
	]
	names = []
	for key, _name, sender, recipient, ago, subject, content in emails:
		doctype, docname = records[key]
		data = {
			"owner": recipient,
			"sent_or_received": "Received",
			"subject": subject,
			"content": content,
			"sender": sender,
			"recipients": recipient,
		}
		names.append(insert_communication(doctype, docname, data, full_names, now - ago))
	return names


def _create_follow_ups(records, session_user, owner_1, owner_3):
	today = TaskDue(session_user).today
	tasks = [
		("Send SOC 2 report and DPA to Alice", "acme", session_user, "High", 0),
		("Confirm pilot scope with Grace", "nextwave", session_user, "Medium", 1),
		("Share revised quote with TechStart", "techstart", owner_1, "High", 2),
		("Chase redlines on PivotTech contract", "pivottech", owner_3, "High", 3),
		("Book onboarding call with Globex", "globex", owner_3, "Medium", 5),
	]
	names = []
	for title, key, assignee, priority, overdue_days in tasks:
		doctype, docname = records[key]
		task = frappe.get_doc(
			{
				"doctype": "CRM Task",
				"title": title,
				"status": "Todo",
				"priority": priority,
				"assigned_to": assignee,
				"all_day": 1,
				"due_date": today - timedelta(days=overdue_days),
				"reference_doctype": doctype,
				"reference_docname": docname,
			}
		).insert(ignore_permissions=True)
		names.append(task.name)
	return names


def _create_meetings(records, session_user, owner_1, owner_2):
	anchor = _meeting_anchor(session_user)
	meetings = [
		("Weekly pipeline review", -4, 30, None, [owner_1, owner_2]),
		("Acme Corp security review", 0.5, 45, "acme", ["alice.johnson@example.com", owner_1]),
		("ScaleUp Labs pricing call", 2.5, 30, "scaleup", ["iris.chen@example.com"]),
	]
	names = []
	for subject, hours, minutes, key, people in meetings:
		starts_on = anchor + timedelta(hours=hours)
		reference = records[key] if key else (None, None)
		names.append(_insert_event(subject, starts_on, minutes, reference, people))
	return names


def _meeting_anchor(user):
	"""The next half hour in the user's day, kept between 9:00 and 20:00 so every call lands today."""
	due = TaskDue(user)
	day_start = due._day_start(due.today)
	elapsed = (now_datetime() - day_start).total_seconds() / 3600
	hours = min(max(math.ceil(elapsed * 2) / 2, 9), 20)
	return day_start + timedelta(hours=hours)


def _insert_event(subject, starts_on, minutes, reference, people):
	doctype, docname = reference
	event = frappe.get_doc(
		{
			"doctype": "Event",
			"subject": subject,
			"event_type": "Private",
			"starts_on": starts_on,
			"ends_on": starts_on + timedelta(minutes=minutes),
			"reference_doctype": doctype,
			"reference_docname": docname,
			"event_participants": [_participant(person) for person in people],
		}
	).insert(ignore_permissions=True)
	return event.name


def _participant(person):
	"""A meeting row for a demo user (by ID) or a lead (by email); participants are listed by email."""
	if frappe.db.exists("User", person):
		return {
			"email": frappe.utils.get_email_address(person),
			"reference_doctype": "User",
			"reference_docname": person,
		}
	if user := frappe.utils.get_user_by_email(person):
		return {"email": person, "reference_doctype": "User", "reference_docname": user}
	contact = frappe.db.get_value("Contact", {"email_id": person})
	return {"email": person, "reference_doctype": "Contact", "reference_docname": contact}


def _create_new_leads(session_user, owner_1):
	"""One lead routed to the user by a teammate, one nobody has picked up yet."""
	routed = _insert_lead("Nina", "Patel", "Lumen Health", "Website", session_user, hours_ago=2)
	frappe.db.set_value(
		"ToDo", {"reference_type": "CRM Lead", "reference_name": routed}, "assigned_by", owner_1
	)
	ownerless = _insert_lead("Omar", "Haddad", "Brightline Logistics", "Email", None, hours_ago=5)
	return [routed, ownerless]


def _insert_lead(first_name, last_name, organization, source, owner, hours_ago):
	ts = now_datetime() - timedelta(hours=hours_ago)
	lead = frappe.get_doc(
		{
			"doctype": "CRM Lead",
			"first_name": first_name,
			"last_name": last_name,
			"email": f"{first_name.lower()}.{last_name.lower()}@example.com",
			"organization": organization,
			"source": source,
			"status": "New",
			"lead_owner": owner,
		}
	).insert(ignore_permissions=True)
	frappe.db.set_value("CRM Lead", lead.name, {"creation": ts, "modified": ts}, update_modified=False)
	return lead.name


def delete_home_signals(data):
	# reply alerts have no from_user, so the demo user cleanup misses them
	communications = data.get("communications") or [""]
	frappe.db.delete(
		"CRM Notification",
		{"notification_type_doctype": "Communication", "notification_type_doc": ["in", communications]},
	)
	for doctype, key in (("Event", "events"), ("CRM Task", "tasks"), ("Communication", "communications")):
		for name in data.get(key, []):
			frappe.delete_doc(doctype, name, ignore_permissions=True, force=True, ignore_missing=True)
	for name in data.get("leads", []):
		frappe.delete_doc("CRM Lead", name, ignore_permissions=True, force=True, ignore_missing=True)


def clear_home_cache():
	frappe.cache.delete_keys("crm:home:team_overview:")
