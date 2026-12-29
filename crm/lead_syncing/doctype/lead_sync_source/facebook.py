from zoneinfo import ZoneInfo

import frappe
import requests
from frappe.exceptions import ValidationError
from frappe.utils import get_datetime, get_request_session, get_system_timezone, now_datetime

FB_GRAPH_API_BASE = "https://graph.facebook.com"
FB_GRAPH_API_VERSION = "v23.0"
# Meta compares whole seconds and its clock is not ours, so each run re-reads a few
# minutes before the last one. Leads already imported are skipped, so this is safe.
SYNC_OVERLAP_SECONDS = 5 * 60


class DuplicateLeadError(ValidationError):
	pass


def get_fb_graph_api_url(endpoint: str) -> str:
	if endpoint.startswith("/"):
		endpoint = endpoint[1:]

	return f"{FB_GRAPH_API_BASE}/{FB_GRAPH_API_VERSION}/{endpoint}"


def get_from_facebook(url: str, access_token: str, params: dict | None = None) -> dict:
	"""Facebook's answer; throws when it refuses. The token stays out of the Error Log: it is a header,
	as errors show the address, and this does not use make_get_request, which also logs the form."""
	response = answer = failure = None
	try:
		response = get_request_session().get(
			url, headers={"Authorization": f"Bearer {access_token}"}, params=params, timeout=120
		)
		answer = response.json()
	except (requests.RequestException, ValueError) as error:
		# thrown below: from here the log would also show this error, which can have the token
		failure = type(error).__name__ if response is None else f"HTTP {response.status_code}"
	if failure:
		frappe.throw(frappe._("Could not reach Facebook ({0}). Try again.").format(failure))
	if not response.ok:
		message = (answer.get("error") or {}).get("message") or response.reason
		message = message.replace(access_token, "***")
		frappe.throw(frappe._("Facebook refused the request: {0}").format(message))
	return answer


class FacebookSyncSource:
	def __init__(
		self,
		access_token: str,
		form_id: str,
		source_name: str | None = None,
	):
		self.access_token = access_token
		self.form_id = form_id
		self.source_name = source_name
		self.form_questions_mapping = None

	def get_api_url(self, endpoint: str) -> str:
		return get_fb_graph_api_url(endpoint)

	def sync(self):
		# leads that arrive while this run is busy are picked up by the next one
		started_at = now_datetime()
		leads = self.fetch_leads()
		for lead in leads:
			self.sync_single_lead(lead)
		self.update_last_synced_at(started_at)

	def sync_single_lead(self, lead, raise_exception=False):
		if frappe.db.exists("CRM Lead", {"facebook_lead_id": lead["id"]}):
			return

		question_to_field_map = self.get_form_questions_mapping()
		# Meta sends some fields, like inbox_url, without any values
		lead_data = {item["name"]: item["values"][0] for item in lead["field_data"] if item.get("values")}
		crm_lead_data = {
			question_to_field_map.get(k): v for k, v in lead_data.items() if k in question_to_field_map
		}
		crm_lead_data["source"] = "Facebook"
		crm_lead_data["facebook_lead_id"] = lead["id"]
		crm_lead_data["facebook_form_id"] = self.form_id

		try:
			self.validate_duplicate_lead(crm_lead_data, question_to_field_map)
			return frappe.get_doc(
				{
					"doctype": "CRM Lead",
					**crm_lead_data,
				}
			).insert(ignore_permissions=True)
		except (frappe.UniqueValidationError, DuplicateLeadError):
			self.create_failure_log(lead, "Duplicate")
			if raise_exception:
				raise
		except Exception:
			self.create_failure_log(lead, traceback=frappe.get_traceback(with_context=True))
			if raise_exception:
				raise

	def fetch_leads(self):
		url = self.get_api_url(f"/{self.form_id}/leads")
		params = {
			"fields": "id,created_time,field_data",
			"limit": 100000,  # TODO: pagination
		}

		filtering = []
		if self.last_synced_at:
			timestamp = site_time_to_unix(self.last_synced_at) - SYNC_OVERLAP_SECONDS
			filtering.append({"field": "time_created", "operator": "GREATER_THAN", "value": timestamp})
			params["filtering"] = frappe.as_json(filtering)

		return get_from_facebook(url, self.access_token, params).get("data", [])

	def get_form_questions_mapping(self):
		if self.form_questions_mapping:
			return self.form_questions_mapping

		form_questions = frappe.db.get_all(
			"Facebook Lead Form Question",
			filters={"parent": self.form_id},
			fields=["key", "mapped_to_crm_field"],
		)
		self.form_questions_mapping = {
			q["key"]: q["mapped_to_crm_field"] for q in form_questions if q["mapped_to_crm_field"]
		}

		return self.form_questions_mapping

	@property
	def last_synced_at(self):
		return frappe.db.get_value(
			"Lead Sync Source", self.source_name or {"facebook_lead_form": self.form_id}, "last_synced_at"
		)

	def create_failure_log(
		self, lead_data: dict | None = None, type: str = "Failure", traceback: str | None = None
	):
		return frappe.get_doc(
			{
				"doctype": "Failed Lead Sync Log",
				"type": type,
				"lead_data": frappe.as_json(lead_data),
				"source": self.get_source_name(),
				"traceback": traceback,
			}
		).insert(ignore_permissions=True)

	def update_last_synced_at(self, synced_at):
		frappe.db.set_value(
			"Lead Sync Source",
			self.source_name or {"facebook_lead_form": self.form_id},
			"last_synced_at",
			synced_at,
		)

	def get_source_name(self):
		if self.source_name:
			return self.source_name

		return frappe.db.get_value("Lead Sync Source", {"facebook_lead_form": self.form_id}, "name")

	def validate_duplicate_lead(self, lead_data: dict, field_mapping: dict):
		# a field Meta left empty only matches leads where that field is empty too
		validation_filters = {
			crm_field: lead_data.get(crm_field) or ("is", "not set") for crm_field in field_mapping.values()
		}
		validation_filters["facebook_form_id"] = lead_data["facebook_form_id"]  # only for this campaign
		if frappe.db.exists("CRM Lead", validation_filters):
			raise DuplicateLeadError


def site_time_to_unix(value) -> int:
	"""Datetimes are stored in the site's time zone, Meta filters on Unix time."""
	return int(get_datetime(value).replace(tzinfo=ZoneInfo(get_system_timezone())).timestamp())


def fetch_and_store_pages_from_facebook(access_token: str) -> list[dict]:
	if not access_token:
		frappe.throw(frappe._("Access token is required"))

	account_details = get_fb_account_details(access_token)
	if not account_details.get("id"):
		frappe.throw(frappe._("Invalid access token provided for Facebook."))

	url = get_fb_graph_api_url("/me/accounts")
	pages = get_from_facebook(url, access_token).get("data", [])
	# Facebook gives no token for a page that the user cannot manage
	all_pages, pages = pages, [page for page in pages if page.get("access_token")]
	if all_pages and not pages:
		frappe.msgprint(
			frappe._("Facebook gave no access to your pages. Check the permissions of the token.")
		)
	for page in pages:
		page_id = page["id"]
		already_synced = frappe.db.exists("Facebook Page", page_id)
		if not already_synced:
			create_facebook_page_in_db(page, account_details)
		forms = fetch_and_store_leadgen_forms_from_facebook(page_id, page["access_token"])
		page["forms"] = forms

	return pages


def get_fb_account_details(access_token: str) -> dict:
	url = get_fb_graph_api_url("me")
	try:
		response = get_from_facebook(url, access_token)
	except Exception as _:
		frappe.throw(frappe._("Please check your access token"))
	return response


def create_facebook_page_in_db(page: dict, account_details: dict) -> None:
	frappe.get_doc(
		{
			"doctype": "Facebook Page",
			"page_name": page["name"],
			"id": page["id"],
			"category": page["category"],
			"access_token": page["access_token"],
			"account_id": account_details["id"],
		}
	).insert(ignore_permissions=True)


def fetch_and_store_leadgen_forms_from_facebook(page_id: str, page_access_token: str) -> list[dict]:
	fields = "id,name,questions"
	url = get_fb_graph_api_url(f"/{page_id}/leadgen_forms")
	forms = get_from_facebook(url, page_access_token, {"fields": fields, "limit": 15000}).get("data", [])
	for form in forms:
		form_id = form["id"]
		already_synced = frappe.db.exists("Facebook Lead Form", form_id)
		if already_synced:
			continue
		create_facebook_lead_form_in_db(form, page_id)

	return forms


def create_facebook_lead_form_in_db(form: dict, page_id: str) -> None:
	form_doc = frappe.get_doc(
		{
			"doctype": "Facebook Lead Form",
			"form_name": form["name"],
			"id": form["id"],
			"page": page_id,
			"questions": form["questions"],
		}
	)
	form_doc.insert(ignore_permissions=True)


def get_pages_with_forms() -> list[dict]:
	pages = frappe.db.get_all("Facebook Page", fields=["id", "name"])
	for page in pages:
		forms = frappe.db.get_all("Facebook Lead Form", filters={"page": page["id"]}, fields=["id", "name"])
		page["forms"] = forms
	return pages
