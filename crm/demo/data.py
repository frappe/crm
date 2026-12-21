import json

import frappe
from frappe.utils.background_jobs import is_job_enqueued
from frappe.utils.telemetry import capture

DEMO_STATE_KEY = "crm_demo_data_created"
DEMO_LEADS_KEY = "crm_demo_leads"
DEMO_NOTES_KEY = "crm_demo_notes"
DEMO_TASKS_KEY = "crm_demo_tasks"
DEMO_CALL_LOGS_KEY = "crm_demo_call_logs"
DEMO_ACTIVITIES_KEY = "crm_demo_activities"
DEMO_DEALS_KEY = "crm_demo_deals"
DEMO_HOME_KEY = "crm_demo_home"
DEMO_AUTOMATIONS_KEY = "crm_demo_automations"
DEMO_DISCARDED_KEY = "crm_demo_data_discarded"
DEMO_FAILED_KEY = "crm_demo_data_failed"
DEMO_JOB_ID = "crm_demo_data"


def queue_demo_data():
	"""Create demo data in the background, unless it exists or the user replaced it with their own."""
	if frappe.db.get_default(DEMO_STATE_KEY) or frappe.db.get_default(DEMO_DISCARDED_KEY):
		return
	# after commit: the job reads the flags this request changed
	frappe.enqueue(
		create_demo_data_in_background,
		queue="long",
		job_id=DEMO_JOB_ID,
		deduplicate=True,
		enqueue_after_commit=True,
	)


def add_demo_data():
	"""Queue demo data the user asked for, also after it was discarded or a run failed."""
	frappe.db.set_default(DEMO_DISCARDED_KEY, None)
	frappe.db.set_default(DEMO_FAILED_KEY, None)
	queue_demo_data()


def get_demo_data_state() -> str:
	"""ready, creating (the job is queued or running), failed (the last run) or none."""
	if frappe.db.get_default(DEMO_STATE_KEY):
		return "ready"
	if is_job_enqueued(DEMO_JOB_ID):
		return "creating"
	if frappe.db.get_default(DEMO_FAILED_KEY):
		return "failed"
	return "none"


def count_demo_records() -> dict:
	"""How many demo leads and deals are still in the CRM."""
	lead_names = json.loads(frappe.db.get_default(DEMO_LEADS_KEY) or "[]")
	deal_data = json.loads(frappe.db.get_default(DEMO_DEALS_KEY) or "{}")
	deal_names = deal_data.get("deals", []) if isinstance(deal_data, dict) else []
	return {
		"leads": frappe.db.count("CRM Lead", {"name": ["in", lead_names]}) if lead_names else 0,
		"deals": frappe.db.count("CRM Deal", {"name": ["in", deal_names]}) if deal_names else 0,
	}


def create_demo_data(_args: dict | None = None):
	if frappe.db.get_default(DEMO_STATE_KEY) or frappe.db.get_default(DEMO_DISCARDED_KEY):
		return

	from crm.demo.activities import create_demo_activities
	from crm.demo.automations import create_demo_automations
	from crm.demo.call_logs import create_demo_call_logs
	from crm.demo.deals import create_demo_deals
	from crm.demo.leads import create_demo_leads
	from crm.demo.notes import create_demo_notes
	from crm.demo.tasks import create_demo_tasks
	from crm.demo.users import create_demo_users

	demo_users = create_demo_users()
	lead_names = create_demo_leads(demo_users)
	note_names = create_demo_notes(lead_names, demo_users)
	task_names = create_demo_tasks(lead_names, demo_users)
	call_log_names = create_demo_call_logs(lead_names, demo_users)
	activity_data = create_demo_activities(lead_names, demo_users)

	from crm.demo.leads import rebackdate_demo_leads

	rebackdate_demo_leads(lead_names, demo_users)

	deal_data = create_demo_deals(lead_names, demo_users)

	from crm.demo.home import clear_home_cache, create_home_signals

	home_data = create_home_signals(lead_names, deal_data["deals"], demo_users)
	frappe.db.set_default(DEMO_HOME_KEY, json.dumps(home_data))
	frappe.db.set_default(DEMO_LEADS_KEY, json.dumps(lead_names))
	frappe.db.set_default(DEMO_NOTES_KEY, json.dumps(note_names))
	frappe.db.set_default(DEMO_TASKS_KEY, json.dumps(task_names))
	frappe.db.set_default(DEMO_CALL_LOGS_KEY, json.dumps(call_log_names))
	frappe.db.set_default(DEMO_ACTIVITIES_KEY, json.dumps(activity_data))
	frappe.db.set_default(DEMO_DEALS_KEY, json.dumps(deal_data))
	frappe.db.set_default(DEMO_AUTOMATIONS_KEY, json.dumps(create_demo_automations()))
	frappe.db.set_default(DEMO_STATE_KEY, "1")
	clear_home_cache()

	capture("demo_data_created", "crm")


def create_demo_data_in_background():
	try:
		create_demo_data()
	except Exception:
		# none of a half-made run stays; the setup chat shows Try again
		frappe.db.rollback()
		frappe.db.set_default(DEMO_FAILED_KEY, "1")
		frappe.db.commit()  # nosemgrep
		frappe.publish_realtime("crm_demo_data_failed", user=frappe.session.user)
		raise
	frappe.db.commit()  # discard_demo_data reads the state key from another request  # nosemgrep
	# the user may have imported their own leads while this was running
	if _get_committed_default(DEMO_DISCARDED_KEY):
		clear_demo_data()
		return
	frappe.publish_realtime("crm_demo_data_ready", user=frappe.session.user)


def discard_demo_data():
	"""Replace demo data with the user's own: clear it and keep it from being created again."""
	frappe.db.set_default(DEMO_DISCARDED_KEY, "1")
	frappe.db.commit()  # a running demo job checks this flag once it has committed  # nosemgrep
	if _get_committed_default(DEMO_STATE_KEY):
		clear_demo_data()


def _get_committed_default(key):
	# defaults are cached, the cache can lag a commit from another process
	return frappe.db.get_value("DefaultValue", {"parent": "__default", "defkey": key}, "defvalue")


def clear_demo_data():
	if not frappe.db.get_default(DEMO_STATE_KEY):
		return

	from crm.demo.activities import delete_demo_activities
	from crm.demo.automations import delete_demo_automations
	from crm.demo.call_logs import delete_demo_call_logs
	from crm.demo.deals import delete_demo_deals
	from crm.demo.home import clear_home_cache, delete_home_signals
	from crm.demo.leads import delete_demo_leads
	from crm.demo.notes import delete_demo_notes
	from crm.demo.tasks import delete_demo_tasks
	from crm.demo.users import DEMO_USER_EMAILS, delete_demo_users

	lead_names = json.loads(frappe.db.get_default(DEMO_LEADS_KEY) or "[]")
	note_names = json.loads(frappe.db.get_default(DEMO_NOTES_KEY) or "[]")
	task_names = json.loads(frappe.db.get_default(DEMO_TASKS_KEY) or "[]")
	call_log_names = json.loads(frappe.db.get_default(DEMO_CALL_LOGS_KEY) or "[]")
	activity_data = json.loads(frappe.db.get_default(DEMO_ACTIVITIES_KEY) or "{}")
	deal_data = json.loads(frappe.db.get_default(DEMO_DEALS_KEY) or "{}")
	delete_home_signals(json.loads(frappe.db.get_default(DEMO_HOME_KEY) or "{}"))
	delete_demo_automations(json.loads(frappe.db.get_default(DEMO_AUTOMATIONS_KEY) or "[]"))
	delete_demo_deals(deal_data, lead_names)
	delete_demo_activities(activity_data)
	delete_demo_notes(note_names)
	delete_demo_tasks(task_names)
	delete_demo_call_logs(call_log_names)
	delete_demo_leads(lead_names)
	delete_demo_users(DEMO_USER_EMAILS)
	frappe.db.set_default(DEMO_LEADS_KEY, None)
	frappe.db.set_default(DEMO_NOTES_KEY, None)
	frappe.db.set_default(DEMO_TASKS_KEY, None)
	frappe.db.set_default(DEMO_CALL_LOGS_KEY, None)
	frappe.db.set_default(DEMO_ACTIVITIES_KEY, None)
	frappe.db.set_default(DEMO_DEALS_KEY, None)
	frappe.db.set_default(DEMO_HOME_KEY, None)
	frappe.db.set_default(DEMO_AUTOMATIONS_KEY, None)
	frappe.db.set_default(DEMO_STATE_KEY, None)
	clear_home_cache()

	capture("demo_data_cleared", "crm")
