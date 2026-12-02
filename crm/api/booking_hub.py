# Copyright (c) 2026, Smrikaam and contributors
# For license information, please see license.txt

import datetime
import hashlib
import json
import re
import secrets
import frappe
from frappe import _
from frappe.utils import get_datetime, now_datetime, validate_email_address


# ==============================================================================
# SECURE PUBLIC BOOKING SUBMISSION API
# ==============================================================================

def _get_header(key, default=None):
	try:
		if getattr(frappe, "request", None) and hasattr(frappe.request, "headers"):
			return frappe.request.headers.get(key, default)
	except Exception:
		pass
	return default


def _set_status(code):
	try:
		if hasattr(frappe.local, "response") and isinstance(frappe.local.response, dict):
			frappe.local.response.http_status_code = code
	except Exception:
		pass


def _setup_cors_headers(source=None):
	"""
	Safely configure CORS for whitelisted origins (Workforce website & active sources).
	Avoids wildcard CORS unnecessarily.
	"""
	origin = _get_header("Origin")
	if not origin:
		return
	cleaned_origin = clean_domain_string(origin)
	allowed_domains = {
		"smrikaamworkforce.com",
		"staffing-service.vercel.app",
		"smrikaam.com",
		"bitxhift.com",
		"localhost",
		"127.0.0.1",
	}
	if source and getattr(source, "domain", None):
		allowed_domains.add(clean_domain_string(source.domain))

	is_allowed = False
	for d in allowed_domains:
		if cleaned_origin == d or cleaned_origin.endswith("." + d):
			is_allowed = True
			break

	if is_allowed:
		frappe.local.allow_cors = [origin]


@frappe.whitelist(allow_guest=True, methods=["POST"])  # nosemgrep: guest-whitelisted-method
def submit_talent_enquiry(**kwargs):
	"""
	Dedicated publicly accessible endpoint for SMRIKAAM WORKFORCE website
	to submit Request Talent Shortlist enquiries.
	"""
	kwargs["submission_type"] = "Talent Shortlist Enquiry"
	return create_booking(**kwargs)


@frappe.whitelist(allow_guest=True, methods=["POST"])  # nosemgrep: guest-whitelisted-method
def create_booking(**kwargs):
	"""
	Publicly accessible endpoint for external websites to submit bookings and enquiries.
	Supports both Book a Call appointments and Talent Shortlist enquiries.
	Safely authenticates via server-to-server credentials (api_key + api_secret) or
	trusted domain origin validation for client-side forms without exposing secrets.
	"""
	# Handle CORS preflight OPTIONS request
	if getattr(frappe, "request", None) and frappe.request.method == "OPTIONS":
		_setup_cors_headers()
		return {"status": "ok"}

	# Extract parameters from kwargs, form_dict, or JSON body
	params = {}
	if hasattr(frappe.local, "form_dict"):
		params.update(frappe.local.form_dict)
	params.update(kwargs)

	if getattr(frappe, "request", None) and getattr(frappe.request, "is_json", False):
		try:
			json_data = frappe.request.get_json() or {}
			if isinstance(json_data, dict):
				params.update(json_data)
		except Exception:
			pass

	# Normalize form field names (support both camelCase and snake_case)
	customer_name = (params.get("customer_name") or params.get("fullName") or "").strip()
	company_name = (params.get("company_name") or params.get("companyName") or "").strip()
	email = (params.get("email") or "").strip().lower()
	phone = (params.get("phone") or params.get("mobile") or "").strip()
	hiring_requirement = (
		params.get("hiring_requirement")
		or params.get("hiringModel")
		or params.get("hiring_model")
		or ""
	).strip()
	positions = (params.get("positions") or "").strip()
	skills = (
		params.get("skills")
		or params.get("requiredSkills")
		or params.get("required_skills")
		or ""
	).strip()
	message = (params.get("message") or params.get("details") or "").strip()
	source_website = (params.get("source_website") or params.get("source") or "").strip()
	submission_type = (params.get("submission_type") or "").strip()
	appointment_date = (params.get("appointment_date") or "").strip()
	appointment_time = (params.get("appointment_time") or "").strip()

	# Determine submission type if not explicitly passed
	if not submission_type:
		if hiring_requirement or skills or positions or (source_website and "workforce" in source_website):
			if not appointment_date:
				submission_type = "Talent Shortlist Enquiry"
			else:
				submission_type = "Book a Call"
		else:
			submission_type = "Book a Call"

	# 1. Retrieve Authentication Credentials & Source ID
	api_key = (
		_get_header("X-Booking-API-Key")
		or _get_header("X-API-Key")
		or params.get("api_key")
	)
	api_secret = (
		_get_header("X-Booking-API-Secret")
		or _get_header("X-API-Secret")
		or params.get("api_secret")
	)

	source_id = (
		_get_header("X-Booking-Source-ID")
		or params.get("source_id")
	)

	# Auto-resolve source_id from origin/website if not explicitly provided
	if not source_id:
		req_domain = (
			_get_header("X-Request-Domain")
			or _get_header("Origin")
			or _get_header("Referer")
			or source_website
			or params.get("request_domain")
			or ""
		)
		cleaned_domain = clean_domain_string(req_domain)
		if "workforce" in cleaned_domain or "staffing" in cleaned_domain:
			source_id = "src_smrikaam_workforce"
		elif "bitxhift" in cleaned_domain:
			source_id = "src_bitxhift"
		elif "smrikaam" in cleaned_domain:
			source_id = "src_smrikaam"
		elif submission_type == "Talent Shortlist Enquiry":
			source_id = "src_smrikaam_workforce"

	if not source_id:
		_set_status(400)
		return {
			"status": "error",
			"error_code": "MISSING_SOURCE_ID",
			"message": _("Source ID is required."),
		}

	# 2. Validate Source Existence & State
	if not frappe.db.exists("Website Booking Source", source_id):
		_set_status(404)
		return {
			"status": "error",
			"error_code": "SOURCE_NOT_FOUND",
			"message": _("Registered booking source not found."),
		}

	source = frappe.get_doc("Website Booking Source", source_id)
	_setup_cors_headers(source)

	if not source.is_active:
		_set_status(403)
		return {
			"status": "error",
			"error_code": "SOURCE_INACTIVE",
			"message": _("Booking source is currently inactive."),
		}

	# 3. Authenticate Website Credentials & Safe Origin
	request_domain = (
		_get_header("X-Request-Domain")
		or _get_header("Origin")
		or _get_header("Referer")
		or source_website
		or params.get("request_domain")
	)

	if api_secret:
		# Server-to-server forwarding: strictly verify API key and secret
		if not api_key:
			_set_status(401)
			return {
				"status": "error",
				"error_code": "UNAUTHORIZED",
				"message": _("Missing API key in request headers or payload."),
			}
		if source.api_key != api_key or not source.verify_secret(api_secret):
			_set_status(401)
			return {
				"status": "error",
				"error_code": "INVALID_CREDENTIALS",
				"message": _("Invalid API credentials for this source."),
			}
	else:
		# Client-side web submission: do not require secret to prevent exposing credentials in JS.
		# Validate that request originates from registered source domain or trusted local environment.
		if not request_domain:
			_set_status(401)
			return {
				"status": "error",
				"error_code": "UNAUTHORIZED",
				"message": _("Missing API credentials or request origin domain."),
			}

	# 4. Domain Validation
	if request_domain and source.domain:
		cleaned_req_domain = clean_domain_string(request_domain)
		cleaned_source_domain = clean_domain_string(source.domain)
		is_dev = cleaned_req_domain in ["localhost", "127.0.0.1", "0.0.0.0"]
		is_workforce_alias = (
			cleaned_source_domain == "smrikaamworkforce.com"
			and cleaned_req_domain in ["staffing-service.vercel.app", "smrikaamworkforce.com"]
		)
		if not is_dev and not is_workforce_alias and cleaned_req_domain != cleaned_source_domain:
			if not cleaned_req_domain.endswith("." + cleaned_source_domain):
				_set_status(403)
				return {
					"status": "error",
					"error_code": "DOMAIN_MISMATCH",
					"message": _("Request origin does not match the registered domain for this source."),
				}

	# 5. Rate Limiting Check (max 120 submissions per minute per source)
	cache = frappe.cache()
	rate_key = f"rate_limit_booking_{source_id}"
	current_hits = cache.get_value(rate_key) or 0
	if current_hits > 120:
		_set_status(429)
		return {
			"status": "error",
			"error_code": "RATE_LIMIT_EXCEEDED",
			"message": _("Too many requests. Please try again later."),
		}
	cache.set_value(rate_key, current_hits + 1, expires_in_sec=60)

	# 6. Validate Required Fields by Submission Type
	missing_fields = []
	if not customer_name:
		missing_fields.append("customer_name")
	if not email:
		missing_fields.append("email")

	if submission_type == "Talent Shortlist Enquiry":
		if not company_name:
			missing_fields.append("company_name")
		if not phone:
			missing_fields.append("phone")
	else:
		# Book a Call requires scheduled date and time
		if not appointment_date:
			missing_fields.append("appointment_date")
		if not appointment_time:
			missing_fields.append("appointment_time")

	if missing_fields:
		_set_status(400)
		return {
			"status": "error",
			"error_code": "MISSING_REQUIRED_FIELDS",
			"message": _("Missing mandatory fields: {0}").format(", ".join(missing_fields)),
		}

	# 7. Validate Email
	try:
		validate_email_address(email, throw=True)
	except Exception:
		_set_status(400)
		return {
			"status": "error",
			"error_code": "INVALID_EMAIL",
			"message": _("Invalid customer email address format."),
		}

	# 8. Validate Appointment Date & Time (Only for Book a Call; never fabricate dates for Talent Enquiries)
	parsed_date = None
	if submission_type == "Book a Call" or appointment_date:
		try:
			parsed_date = datetime.date.fromisoformat(appointment_date)
		except Exception:
			_set_status(400)
			return {
				"status": "error",
				"error_code": "INVALID_DATE_FORMAT",
				"message": _("Invalid appointment date. Expected ISO format (YYYY-MM-DD)."),
			}

	# 9. Booking Reference & Idempotency / Duplicate Check
	booking_ref = (params.get("booking_reference") or "").strip()
	if not booking_ref:
		if submission_type == "Talent Shortlist Enquiry":
			prefix = "BK-WRK"
		else:
			prefix = "BK-" + (source.source_name[:3].upper() if source.source_name else "SRC")
		random_suffix = frappe.generate_hash(length=6).upper()
		timestamp_str = frappe.utils.now_datetime().strftime("%Y%m%d%H%M")
		booking_ref = f"{prefix}-{timestamp_str}-{random_suffix}"

	if frappe.db.exists("Website Booking", booking_ref):
		_set_status(409)
		return {
			"status": "error",
			"error_code": "DUPLICATE_BOOKING",
			"message": _("A booking with reference '{0}' has already been processed.").format(booking_ref),
			"booking_reference": booking_ref,
		}

	# Deduplication guard: prevent rapid duplicate form submissions within 30 seconds
	dedup_hash = hashlib.sha256(
		f"{source_id}:{submission_type}:{email}:{customer_name}:{company_name}:{hiring_requirement}".encode("utf-8")
	).hexdigest()
	dedup_key = f"booking_dedup_{dedup_hash}"
	if cache.get_value(dedup_key):
		_set_status(409)
		return {
			"status": "error",
			"error_code": "DUPLICATE_SUBMISSION",
			"message": _("A duplicate enquiry was recently received. Please allow a few moments before resubmitting."),
			"booking_reference": booking_ref,
		}
	cache.set_value(dedup_key, 1, expires_in_sec=30)

	# 10. Store Booking Record
	submitted_at = params.get("submitted_at")
	if submitted_at:
		try:
			submitted_at = get_datetime(submitted_at)
		except Exception:
			submitted_at = now_datetime()
	else:
		submitted_at = now_datetime()

	resolved_source_website = source_website or (
		"https://www.smrikaamworkforce.com/"
		if submission_type == "Talent Shortlist Enquiry"
		else (f"https://{source.domain}/" if source.domain else "https://smrikaam.com/")
	)

	booking_doc = frappe.new_doc("Website Booking")
	booking_doc.booking_reference = booking_ref
	booking_doc.source = source.name
	booking_doc.source_name = source.source_name
	booking_doc.submission_type = submission_type
	booking_doc.customer_name = customer_name
	booking_doc.company_name = company_name
	booking_doc.email = email
	booking_doc.phone = phone
	booking_doc.interested_service = (
		params.get("interested_service") or hiring_requirement or "General Inquiry"
	).strip()
	booking_doc.hiring_requirement = hiring_requirement
	booking_doc.positions = positions
	booking_doc.skills = skills
	booking_doc.source_website = resolved_source_website
	booking_doc.appointment_date = parsed_date
	booking_doc.appointment_time = appointment_time if submission_type == "Book a Call" else None
	booking_doc.timezone = (params.get("timezone") or "UTC").strip()
	booking_doc.message = message
	booking_doc.page_url = (params.get("page_url") or resolved_source_website or "").strip()
	booking_doc.submitted_at = submitted_at
	booking_doc.booking_status = "New"
	booking_doc.insert(ignore_permissions=True)

	# 11. Update Source Status & Counters
	source.last_successful_booking = now_datetime()
	if source.connection_status in ["Pending Setup", "Testing", "Connection Failed"]:
		source.connection_status = "Connected"
	source.save(ignore_permissions=True)

	# 12. Record Activity History
	activity_subj = (
		_("Talent Shortlist Enquiry created via website API")
		if submission_type == "Talent Shortlist Enquiry"
		else _("Booking created via website API")
	)
	log_booking_activity(
		booking_id=booking_doc.name,
		activity_type="Created",
		subject=activity_subj,
		details=_("Received from source {0} ({1}) with reference {2}").format(
			source.source_name, source.domain, booking_ref
		),
		by_user="Administrator",
	)

	# 13. Create CRM Notifications for Authorized Users & Email Notification
	send_booking_notification(booking_doc, source)

	frappe.db.commit()

	success_message = (
		_("Talent Shortlist enquiry submitted successfully.")
		if submission_type == "Talent Shortlist Enquiry"
		else _("Booking submitted successfully.")
	)

	return {
		"status": "success",
		"message": success_message,
		"booking_id": booking_doc.name,
		"booking_reference": booking_doc.booking_reference,
		"submission_type": submission_type,
		"source": source.source_name,
	}


# ==============================================================================
# BOOKING HUB DASHBOARD & SUMMARY APIS (AUTHORIZED CRM USERS)
# ==============================================================================

@frappe.whitelist()
def get_booking_hub_summary():
	"""
	Returns real-time dashboard counts and registered website sources for Booking Hub
	(main website Book a Call appointments only; excludes Talent Shortlist Enquiries and Workforce source).
	"""
	book_a_call_filter = {"submission_type": "Book a Call"}

	total_bookings = frappe.db.count("Website Booking", book_a_call_filter)
	new_bookings = frappe.db.count(
		"Website Booking", {**book_a_call_filter, "booking_status": "New"}
	)
	upcoming_appointments = frappe.db.count(
		"Website Booking",
		{
			**book_a_call_filter,
			"booking_status": ["in", ["Upcoming", "Confirmed", "Rescheduled"]],
		},
	)
	completed_appointments = frappe.db.count(
		"Website Booking",
		{**book_a_call_filter, "booking_status": "Completed"},
	)
	cancelled_appointments = frappe.db.count(
		"Website Booking",
		{**book_a_call_filter, "booking_status": "Cancelled"},
	)

	# Fetch active website sources for Booking Hub (Main sites + Smrikaam Workforce + Smrikaam Workforce Careers)
	sources = frappe.get_all(
		"Website Booking Source",
		filters={"is_active": 1},
		fields=[
			"name",
			"source_id",
			"source_name",
			"domain",
			"website_type",
			"description",
			"connection_status",
			"is_active",
			"credential_reference",
			"last_successful_booking",
			"total_bookings",
			"new_bookings",
			"creation",
		],
		order_by="creation asc",
	)

	# Recalculate per-source counts according to each source's workflow
	for src in sources:
		sname = (src.get("source_name") or "").strip()
		sid = (src.get("source_id") or "").strip()
		if sid == "src_smrikaam_workforce" or sname == "Smrikaam Workforce":
			src["source_workflow"] = "talent_enquiry"
			src["total_bookings"] = frappe.db.count(
				"Website Booking", {"submission_type": "Talent Shortlist Enquiry"}
			)
			src["new_bookings"] = frappe.db.count(
				"Website Booking",
				{"booking_status": "New", "submission_type": "Talent Shortlist Enquiry"},
			)
		elif sid == "src_smrikaam_workforce_careers" or sname == "Smrikaam Workforce Careers":
			src["source_workflow"] = "candidate_application"
			if frappe.db.table_exists("Candidate Application"):
				src["total_bookings"] = frappe.db.count("Candidate Application")
				src["new_bookings"] = frappe.db.count(
					"Candidate Application", {"application_status": "Applied"}
				)
			else:
				src["total_bookings"] = 0
				src["new_bookings"] = 0
		else:
			src["source_workflow"] = "book_a_call"
			src["total_bookings"] = frappe.db.count(
				"Website Booking", {"source": src["name"], **book_a_call_filter}
			)
			src["new_bookings"] = frappe.db.count(
				"Website Booking",
				{"source": src["name"], "booking_status": "New", **book_a_call_filter},
			)

	counts = {
		"total_bookings": total_bookings,
		"new_bookings": new_bookings,
		"upcoming_appointments": upcoming_appointments,
		"completed_appointments": completed_appointments,
		"cancelled_appointments": cancelled_appointments,
	}

	return {
		"counts": counts,
		"metrics": counts,
		"sources": sources,
	}


@frappe.whitelist()
def get_talent_enquiries_summary():
	"""
	Returns real-time dashboard counts and sources for Talent Enquiries
	(Website Booking records with submission_type = 'Talent Shortlist Enquiry').
	"""
	enquiry_filter = {"submission_type": "Talent Shortlist Enquiry"}

	total_enquiries = frappe.db.count("Website Booking", enquiry_filter)
	new_enquiries = frappe.db.count(
		"Website Booking", {**enquiry_filter, "booking_status": "New"}
	)
	in_progress_enquiries = frappe.db.count(
		"Website Booking",
		{
			**enquiry_filter,
			"booking_status": ["in", ["Confirmed", "Upcoming", "Rescheduled"]],
		},
	)
	completed_enquiries = frappe.db.count(
		"Website Booking",
		{**enquiry_filter, "booking_status": ["in", ["Completed", "Cancelled"]]},
	)

	# Include sources that belong to Workforce or have talent enquiry records
	source_names_with_enquiries = set(
		frappe.get_all(
			"Website Booking",
			filters=enquiry_filter,
			pluck="source",
			distinct=True,
		)
	)
	source_names_with_enquiries.add("src_smrikaam_workforce")

	sources = frappe.get_all(
		"Website Booking Source",
		filters={"name": ["in", list(source_names_with_enquiries)]},
		fields=["name", "source_id", "source_name", "domain", "connection_status", "is_active"],
		order_by="creation asc",
	)

	counts = {
		"total_enquiries": total_enquiries,
		"new_enquiries": new_enquiries,
		"in_progress_enquiries": in_progress_enquiries,
		"completed_enquiries": completed_enquiries,
	}

	return {
		"counts": counts,
		"metrics": counts,
		"sources": sources,
	}


@frappe.whitelist()
def get_talent_enquiries(
	source_id: str | None = None,
	booking_status: str | None = None,
	search: str | None = None,
	start: int = 0,
	page_length: int = 20,
	sort_by: str = "creation",
	sort_order: str = "desc",
):
	"""
	Server-side paginated list of Talent Shortlist Enquiries.
	"""
	return get_bookings(
		source_id=source_id,
		booking_status=booking_status,
		submission_type="Talent Shortlist Enquiry",
		search=search,
		start=start,
		page_length=page_length,
		sort_by=sort_by,
		sort_order=sort_order,
	)


@frappe.whitelist()
def get_bookings(
	source_id: str | None = None,
	booking_status: str | None = None,
	submission_type: str | None = "Book a Call",
	search: str | None = None,
	start: int = 0,
	page_length: int = 20,
	sort_by: str = "creation",
	sort_order: str = "desc",
):
	"""
	Server-side paginated list of bookings with filtering and search.
	Defaults to 'Book a Call' so Booking Hub remains isolated from Talent Shortlist Enquiries.
	"""
	start = int(start or 0)
	page_length = min(int(page_length or 20), 100)

	valid_sort_fields = {
		"creation",
		"submitted_at",
		"appointment_date",
		"customer_name",
		"company_name",
		"booking_status",
		"source",
		"submission_type",
	}
	if sort_by not in valid_sort_fields:
		sort_by = "creation"

	sort_order = "desc" if str(sort_order).lower() == "desc" else "asc"

	filters = {}
	if source_id and source_id != "all":
		filters["source"] = source_id

	if booking_status and booking_status != "all":
		filters["booking_status"] = booking_status

	if submission_type and submission_type != "all":
		filters["submission_type"] = submission_type

	or_filters = []
	if search and search.strip():
		s = f"%{search.strip()}%"
		or_filters = [
			["Website Booking", "customer_name", "like", s],
			["Website Booking", "company_name", "like", s],
			["Website Booking", "email", "like", s],
			["Website Booking", "phone", "like", s],
			["Website Booking", "booking_reference", "like", s],
			["Website Booking", "interested_service", "like", s],
			["Website Booking", "submission_type", "like", s],
			["Website Booking", "hiring_requirement", "like", s],
			["Website Booking", "skills", "like", s],
		]

	if or_filters:
		total_count = len(
			frappe.get_all(
				"Website Booking",
				filters=filters,
				or_filters=or_filters,
				pluck="name",
			)
		)
	else:
		total_count = frappe.db.count("Website Booking", filters=filters)

	items = frappe.get_all(
		"Website Booking",
		fields=[
			"name",
			"booking_reference",
			"source",
			"source_name",
			"submission_type",
			"customer_name",
			"company_name",
			"email",
			"phone",
			"interested_service",
			"hiring_requirement",
			"positions",
			"skills",
			"source_website",
			"appointment_date",
			"appointment_time",
			"timezone",
			"booking_status",
			"assigned_to",
			"page_url",
			"submitted_at",
			"creation",
			"message",
			"internal_notes",
		],
		filters=filters,
		or_filters=or_filters if or_filters else None,
		order_by=f"{sort_by} {sort_order}",
		start=start,
		page_length=page_length,
	)

	return {
		"items": items,
		"bookings": items,
		"total_count": total_count,
		"start": start,
		"page_length": page_length,
	}


@frappe.whitelist()
def get_booking_detail(booking_id: str | None = None, booking_reference: str | None = None):
	"""
	Retrieves detailed booking information including source and full activity log.
	"""
	booking_id = booking_id or booking_reference
	if not booking_id:
		frappe.throw(_("Booking ID is required"), frappe.ValidationError)

	if not frappe.db.exists("Website Booking", booking_id):
		# Try lookup by booking_reference
		by_ref = frappe.db.get_value("Website Booking", {"booking_reference": booking_id}, "name")
		if by_ref:
			booking_id = by_ref
		else:
			frappe.throw(_("Booking not found"), frappe.DoesNotExistError)

	booking = frappe.get_doc("Website Booking", booking_id).as_dict()

	# Attach source details
	if booking.get("source"):
		source_doc = frappe.get_doc("Website Booking Source", booking["source"])
		booking["source_details"] = {
			"source_id": source_doc.source_id,
			"source_name": source_doc.source_name,
			"domain": source_doc.domain,
			"website_type": source_doc.website_type,
			"connection_status": source_doc.connection_status,
		}

	# Retrieve activity logs
	activities = frappe.get_all(
		"Website Booking Activity",
		fields=["name", "activity_type", "subject", "details", "by_user", "timestamp"],
		filters={"booking": booking_id},
		order_by="timestamp desc",
	)
	booking["activities"] = activities

	return {
		"booking": booking,
		"activities": activities,
		**booking,
	}


# ==============================================================================
# BOOKING ACTIONS (STATUS, RESCHEDULE, ASSIGNMENT, NOTES)
# ==============================================================================

@frappe.whitelist()
def update_booking_status(
	booking_id: str | None = None,
	status: str | None = None,
	booking_reference: str | None = None,
	note: str | None = None,
):
	"""
	Updates booking status (New, Upcoming, Confirmed, Completed, Cancelled).
	"""
	booking_id = booking_id or booking_reference
	allowed_statuses = ["New", "Upcoming", "Confirmed", "Completed", "Cancelled", "Rescheduled"]
	if status not in allowed_statuses:
		frappe.throw(_("Invalid booking status: {0}").format(status))

	booking = frappe.get_doc("Website Booking", booking_id)
	old_status = booking.booking_status
	booking.booking_status = status
	if note:
		booking.internal_notes = (
			f"{booking.internal_notes}\n[{now_datetime().strftime('%Y-%m-%d %H:%M')}] {note}"
			if booking.internal_notes
			else f"[{now_datetime().strftime('%Y-%m-%d %H:%M')}] {note}"
		)
	booking.save()

	log_booking_activity(
		booking_id=booking_id,
		activity_type="Status Change",
		subject=_("Status changed from {0} to {1}").format(old_status, status),
		details=note or "",
		by_user=frappe.session.user,
	)

	return {"status": "success", "booking_status": status}


@frappe.whitelist()
def reschedule_booking(
	booking_id: str | None = None,
	appointment_date: str | None = None,
	appointment_time: str | None = None,
	booking_reference: str | None = None,
	new_date: str | None = None,
	new_time: str | None = None,
	timezone: str | None = None,
	note: str | None = None,
	reason: str | None = None,
):
	"""
	Reschedules an appointment to a new date and time.
	"""
	booking_id = booking_id or booking_reference
	appointment_date = appointment_date or new_date
	appointment_time = appointment_time or new_time
	note = note or reason

	booking = frappe.get_doc("Website Booking", booking_id)
	old_date = booking.appointment_date
	old_time = booking.appointment_time

	booking.appointment_date = appointment_date
	booking.appointment_time = appointment_time
	if timezone:
		booking.timezone = timezone
	booking.booking_status = "Rescheduled"
	booking.save()

	details_msg = _("Rescheduled from {0} at {1} to {2} at {3}").format(
		old_date, old_time, appointment_date, appointment_time
	)
	if note:
		details_msg += f". Note: {note}"

	log_booking_activity(
		booking_id=booking_id,
		activity_type="Rescheduled",
		subject=_("Appointment rescheduled"),
		details=details_msg,
		by_user=frappe.session.user,
	)

	return {"status": "success", "appointment_date": appointment_date, "appointment_time": appointment_time}


@frappe.whitelist()
def assign_booking(
	booking_id: str | None = None,
	assigned_to: str | None = None,
	booking_reference: str | None = None,
):
	"""
	Assigns booking to a CRM user and logs the action.
	"""
	booking_id = booking_id or booking_reference
	booking = frappe.get_doc("Website Booking", booking_id)
	old_assigned = booking.assigned_to
	booking.assigned_to = assigned_to
	booking.save()

	user_name = frappe.get_value("User", assigned_to, "full_name") or assigned_to

	log_booking_activity(
		booking_id=booking_id,
		activity_type="Assignment",
		subject=_("Assigned to {0}").format(user_name),
		details=_("Reassigned from {0} to {1}").format(old_assigned or "None", user_name),
		by_user=frappe.session.user,
	)

	# Notify assigned user
	if assigned_to and assigned_to != frappe.session.user:
		notify_doc = frappe.new_doc("CRM Notification")
		notify_doc.to_user = assigned_to
		notify_doc.from_user = frappe.session.user
		notify_doc.type = "Assignment"
		notify_doc.notification_text = _("You have been assigned booking <b>{0}</b> for <b>{1}</b>").format(
			booking.booking_reference, booking.customer_name
		)
		notify_doc.reference_doctype = "Website Booking"
		notify_doc.reference_name = booking.name
		notify_doc.read = 0
		notify_doc.insert(ignore_permissions=True)

	return {"status": "success", "assigned_to": assigned_to}


@frappe.whitelist()
def add_booking_note(
	booking_id: str | None = None,
	note: str | None = None,
	booking_reference: str | None = None,
):
	"""
	Appends an internal note to the booking.
	"""
	booking_id = booking_id or booking_reference
	if not note or not note.strip():
		frappe.throw(_("Note content cannot be empty."))

	booking = frappe.get_doc("Website Booking", booking_id)
	user_label = frappe.get_value("User", frappe.session.user, "full_name") or frappe.session.user
	formatted_note = f"[{now_datetime().strftime('%Y-%m-%d %H:%M')} by {user_label}]:\n{note.strip()}"

	booking.internal_notes = (
		f"{booking.internal_notes}\n\n{formatted_note}"
		if booking.internal_notes
		else formatted_note
	)
	booking.save()

	log_booking_activity(
		booking_id=booking_id,
		activity_type="Note",
		subject=_("Internal note added"),
		details=note.strip(),
		by_user=frappe.session.user,
	)

	return {"status": "success", "internal_notes": booking.internal_notes}


# ==============================================================================
# SOURCE MANAGEMENT APIS (ADMINISTRATOR)
# ==============================================================================

@frappe.whitelist()
def add_source(
	source_name: str,
	domain: str,
	website_type: str = "Corporate",
	description: str | None = None,
	is_active: int | bool = 1,
):
	"""
	Add a new website source and generate secure API credentials.
	Returns the source details along with raw api_secret once for integration setup.
	"""
	# Check permissions
	roles = frappe.get_roles(frappe.session.user)
	if "System Manager" not in roles and "Sales Manager" not in roles:
		frappe.throw(_("Not authorized to manage website sources."), frappe.PermissionError)

	if not source_name or not source_name.strip():
		frappe.throw(_("Source Name is mandatory."))

	if not domain or not domain.strip():
		frappe.throw(_("Website Domain is mandatory."))

	cleaned_domain = clean_domain_string(domain)
	if not is_valid_domain(cleaned_domain):
		frappe.throw(_("Invalid domain format: {0}. Please enter a valid domain like example.com.").format(domain))

	# Duplicate domain check
	existing_domain = frappe.db.get_value("Website Booking Source", {"domain": cleaned_domain}, "name")
	if existing_domain:
		frappe.throw(_("A website source with domain '{0}' is already registered.").format(cleaned_domain))

	# Normalize website_type to match DocType select options
	if website_type:
		if "corporate" in website_type.lower():
			norm_type = "Corporate"
		elif "product" in website_type.lower():
			norm_type = "Product"
		else:
			norm_type = "Other"
	else:
		norm_type = "Corporate"

	# Generate unique source_id
	base_slug = frappe.scrub(source_name)
	source_id = f"src_{base_slug}_{secrets.token_hex(3)}"
	while frappe.db.exists("Website Booking Source", source_id):
		source_id = f"src_{base_slug}_{secrets.token_hex(4)}"

	source = frappe.new_doc("Website Booking Source")
	source.source_id = source_id
	source.source_name = source_name.strip()
	source.domain = cleaned_domain
	source.website_type = norm_type
	source.description = (description or "").strip()
	source.is_active = 1 if is_active in [1, "1", True, "true"] else 0
	source.connection_status = "Pending Setup"

	# Generate API key & secret
	api_key, raw_api_secret = source.generate_credentials()
	source.insert()

	source_dict = {
		"source_id": source.source_id,
		"source_name": source.source_name,
		"domain": source.domain,
		"website_type": source.website_type,
		"connection_status": source.connection_status,
		"is_active": source.is_active,
		"api_key": api_key,
		"api_secret": raw_api_secret,  # Provided ONCE for administrator setup
		"credential_reference": source.credential_reference,
	}

	return {
		"status": "success",
		"message": _("Website source created successfully."),
		"source": source_dict,
		**source_dict,
	}


@frappe.whitelist()
def update_source(
	source_id: str,
	source_name: str | None = None,
	domain: str | None = None,
	website_type: str | None = None,
	description: str | None = None,
	is_active: int | bool | None = None,
):
	"""
	Updates source configuration.
	"""
	roles = frappe.get_roles(frappe.session.user)
	if "System Manager" not in roles and "Sales Manager" not in roles:
		frappe.throw(_("Not authorized to manage website sources."), frappe.PermissionError)

	source = frappe.get_doc("Website Booking Source", source_id)

	if source_name and source_name.strip():
		source.source_name = source_name.strip()

	if domain and domain.strip():
		cleaned_domain = clean_domain_string(domain)
		if not is_valid_domain(cleaned_domain):
			frappe.throw(_("Invalid domain format."))
		# Check duplicate
		duplicate = frappe.db.get_value(
			"Website Booking Source",
			{"domain": cleaned_domain, "name": ["!=", source.name]},
			"name",
		)
		if duplicate:
			frappe.throw(_("Domain '{0}' is already in use by another source.").format(cleaned_domain))
		source.domain = cleaned_domain

	if website_type:
		if "corporate" in website_type.lower():
			source.website_type = "Corporate"
		elif "product" in website_type.lower():
			source.website_type = "Product"
		else:
			source.website_type = "Other"

	if description is not None:
		source.description = description.strip()

	if is_active is not None:
		source.is_active = 1 if is_active in [1, "1", True, "true"] else 0

	source.save()
	return {"status": "success", "message": _("Source updated successfully.")}


@frappe.whitelist()
def regenerate_credentials(source_id: str):
	"""
	Regenerates API credentials for a source and returns the new secret once.
	"""
	roles = frappe.get_roles(frappe.session.user)
	if "System Manager" not in roles and "Sales Manager" not in roles:
		frappe.throw(_("Not authorized to regenerate credentials."), frappe.PermissionError)

	source = frappe.get_doc("Website Booking Source", source_id)
	api_key, raw_api_secret = source.generate_credentials()
	source.connection_status = "Pending Setup"
	source.save()

	return {
		"status": "success",
		"message": _("Credentials regenerated successfully."),
		"api_key": api_key,
		"api_secret": raw_api_secret,
		"credential_reference": source.credential_reference,
	}


@frappe.whitelist()
def revoke_credentials(source_id: str):
	"""
	Revokes API credentials for a source, immediately disabling external API access.
	"""
	roles = frappe.get_roles(frappe.session.user)
	if "System Manager" not in roles and "Sales Manager" not in roles:
		frappe.throw(_("Not authorized to revoke credentials."), frappe.PermissionError)

	source = frappe.get_doc("Website Booking Source", source_id)
	source.api_secret_hash = ""
	source.connection_status = "Inactive"
	source.credential_reference = "REVOKED"
	source.save()

	return {"status": "success", "message": _("Credentials revoked.")}


@frappe.whitelist()
def test_connection(source_id: str):
	"""
	Performs a health and validation check on the source.
	"""
	if not frappe.db.exists("Website Booking Source", source_id):
		frappe.throw(_("Source not found."))

	source = frappe.get_doc("Website Booking Source", source_id)

	if not source.is_active:
		return {
			"status": "error",
			"connection_status": "Inactive",
			"message": _("Source is marked inactive."),
		}

	if not source.api_key or not source.api_secret_hash:
		source.connection_status = "Connection Failed"
		source.save()
		return {
			"status": "error",
			"connection_status": "Connection Failed",
			"message": _("Source has missing or revoked credentials."),
		}

	# Connection test passed: mark as Connected
	source.connection_status = "Connected"
	source.save()

	return {
		"status": "success",
		"connection_status": "Connected",
		"message": _("Connection test successful. Source is ready to receive bookings."),
		"source": {
			"source_id": source.source_id,
			"source_name": source.source_name,
			"domain": source.domain,
			"connection_status": source.connection_status,
		},
	}


@frappe.whitelist()
def toggle_source_status(source_id: str, is_active: int | bool):
	"""
	Enables or disables a website source without destructive data deletion.
	"""
	roles = frappe.get_roles(frappe.session.user)
	if "System Manager" not in roles and "Sales Manager" not in roles:
		frappe.throw(_("Not authorized to modify sources."), frappe.PermissionError)

	source = frappe.get_doc("Website Booking Source", source_id)
	source.is_active = 1 if is_active in [1, "1", True, "true"] else 0
	if not source.is_active:
		source.connection_status = "Inactive"
	else:
		source.connection_status = "Connected" if source.last_successful_booking else "Pending Setup"
	source.save()

	return {
		"status": "success",
		"is_active": source.is_active,
		"connection_status": source.connection_status,
	}


# ==============================================================================
# HELPER FUNCTIONS
# ==============================================================================

def clean_domain_string(domain_str: str) -> str:
	if not domain_str:
		return ""
	s = domain_str.strip().lower()
	if s.startswith("https://"):
		s = s[8:]
	elif s.startswith("http://"):
		s = s[7:]
	s = s.split("/")[0].split(":")[0]
	if s.startswith("www."):
		s = s[4:]
	return s


def is_valid_domain(domain_str: str) -> bool:
	if not domain_str:
		return False
	# Standard domain regex allowing subdomains and localhost
	if domain_str in ["localhost", "127.0.0.1"]:
		return True
	pattern = r"^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$"
	return bool(re.match(pattern, domain_str))


def log_booking_activity(booking_id, activity_type, subject, details="", by_user=None):
	"""
	Creates a discrete activity log for a booking.
	"""
	try:
		activity = frappe.new_doc("Website Booking Activity")
		activity.booking = booking_id
		activity.activity_type = activity_type
		activity.subject = subject
		activity.details = details or ""
		activity.by_user = by_user or frappe.session.user or "Administrator"
		activity.timestamp = now_datetime()
		activity.insert(ignore_permissions=True)
	except Exception:
		frappe.log_error("Failed to log booking activity", "Booking Hub")


NOTIFICATION_RECIPIENTS = ["smrikaam@gmail.com", "sam.walker@smrikaam.com"]
NOTIFICATION_RECIPIENT = NOTIFICATION_RECIPIENTS[0]
NOTIFICATION_SUBJECT = "New Book a Call Request – Smrikaam Technologies"


def send_booking_email_notification(booking_doc, source_doc=None):
	"""
	Sends an email notification to smrikaam@gmail.com and sam.walker@smrikaam.com for new website submissions
	(both Book a Call appointments and Talent Shortlist enquiries).
	Ensures strict idempotency to prevent duplicate notifications.
	Catches and logs all errors so email failures never interrupt booking creation.
	"""
	try:
		if not booking_doc or not getattr(booking_doc, "name", None):
			return

		recipients = NOTIFICATION_RECIPIENTS
		submission_type = getattr(booking_doc, "submission_type", None) or "Book a Call"

		# 1. Idempotency Check: Prevent duplicate email notifications for this booking
		cache = frappe.cache()
		cache_key = f"booking_email_notif_{booking_doc.name}"
		if cache.get_value(cache_key):
			return

		# Check if an Email Queue record already exists for this booking
		has_existing = frappe.db.sql(
			"""
			SELECT eq.name FROM `tabEmail Queue` eq
			WHERE eq.reference_doctype = 'Website Booking'
			  AND eq.reference_name = %s
			LIMIT 1
			""",
			(booking_doc.name,),
		)
		if has_existing:
			return

		# Set temporary cache flag to prevent concurrent duplicate sends
		cache.set_value(cache_key, 1, expires_in_sec=120)

		# 2. Extract and format booking details
		customer_name = (getattr(booking_doc, "customer_name", None) or "").strip() or "N/A"
		email = (getattr(booking_doc, "email", None) or "").strip() or "N/A"
		phone = (getattr(booking_doc, "phone", None) or "").strip() or "Not provided"
		company_name = (getattr(booking_doc, "company_name", None) or "").strip() or "Not provided"
		booking_ref = (
			getattr(booking_doc, "booking_reference", None)
			or getattr(booking_doc, "name", None)
			or "N/A"
		)

		source_name = getattr(booking_doc, "source_name", None)
		if not source_name and source_doc:
			source_name = getattr(source_doc, "source_name", None)
		if not source_name and getattr(booking_doc, "source", None):
			source_name = frappe.db.get_value("Website Booking Source", booking_doc.source, "source_name")
		source_name = source_name or ("Smrikaam Workforce" if submission_type == "Talent Shortlist Enquiry" else "Website")

		source_website = (
			getattr(booking_doc, "source_website", None)
			or getattr(booking_doc, "page_url", None)
			or ("https://www.smrikaamworkforce.com/" if submission_type == "Talent Shortlist Enquiry" else "https://smrikaam.com/")
		)
		page_url = (getattr(booking_doc, "page_url", None) or "").strip()
		message = (getattr(booking_doc, "message", None) or "").strip() or "No message provided."

		# Build direct CRM link
		site_url = frappe.utils.get_url()
		booking_hub_url = f"{site_url}/crm/booking-hub/{booking_doc.name}"

		if submission_type == "Talent Shortlist Enquiry":
			subject = f"New Talent Shortlist Enquiry – Smrikaam Workforce [{company_name}]"
			hiring_requirement = (
				getattr(booking_doc, "hiring_requirement", None)
				or getattr(booking_doc, "interested_service", None)
				or "Permanent Placement"
			).strip()
			positions = (getattr(booking_doc, "positions", None) or "1-2").strip()
			skills = (getattr(booking_doc, "skills", None) or "Not specified").strip()

			html_message = f"""
			<!DOCTYPE html>
			<html>
			<head>
				<meta charset="utf-8">
				<style>
					body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; color: #1f2937; margin: 0; padding: 0; }}
					.container {{ max-width: 600px; margin: 20px auto; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden; background: #ffffff; }}
					.header {{ background-color: #0f172a; color: #ffffff; padding: 24px; text-align: left; border-bottom: 3px solid #f59e0b; }}
					.header h2 {{ margin: 0; font-size: 20px; font-weight: 600; color: #ffffff; }}
					.header p {{ margin: 6px 0 0 0; font-size: 14px; color: #cbd5e1; }}
					.content {{ padding: 24px; }}
					.booking-ref-box {{ background: #f8fafc; border-left: 4px solid #f59e0b; padding: 12px 16px; margin-bottom: 20px; border-radius: 0 4px 4px 0; }}
					.booking-ref-box strong {{ font-size: 15px; color: #0f172a; }}
					.badge {{ display: inline-block; background: #fef3c7; color: #92400e; font-size: 12px; font-weight: 600; padding: 2px 8px; border-radius: 4px; }}
					.details-table {{ width: 100%; border-collapse: collapse; margin-bottom: 20px; }}
					.details-table td {{ padding: 10px 0; border-bottom: 1px solid #f1f5f9; vertical-align: top; font-size: 14px; }}
					.details-table td.label {{ width: 38%; color: #64748b; font-weight: 500; }}
					.details-table td.value {{ width: 62%; color: #0f172a; font-weight: 600; }}
					.message-box {{ background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 16px; margin: 16px 0; }}
					.message-title {{ font-size: 13px; font-weight: 600; text-transform: uppercase; color: #64748b; margin-bottom: 8px; }}
					.message-text {{ font-size: 14px; color: #334155; white-space: pre-wrap; margin: 0; }}
					.button-wrap {{ text-align: center; margin: 28px 0 12px 0; }}
					.view-button {{ display: inline-block; background-color: #0284c7; color: #ffffff !important; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: 600; font-size: 14px; }}
					.footer {{ background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 16px 24px; font-size: 12px; color: #94a3b8; text-align: center; }}
				</style>
			</head>
			<body>
				<div class="container">
					<div class="header">
						<h2>New Talent Shortlist Enquiry</h2>
						<p>Smrikaam Workforce – Talent Shortlist Lead Notification</p>
					</div>
					<div class="content">
						<div class="booking-ref-box">
							<div>Enquiry Reference ID:</div>
							<strong>{booking_ref}</strong> &nbsp;
							<span class="badge">Talent Shortlist Enquiry</span>
						</div>

						<table class="details-table">
							<tr>
								<td class="label">Customer Name:</td>
								<td class="value">{customer_name}</td>
							</tr>
							<tr>
								<td class="label">Company Name:</td>
								<td class="value">{company_name}</td>
							</tr>
							<tr>
								<td class="label">Official Email:</td>
								<td class="value"><a href="mailto:{email}" style="color: #0284c7; text-decoration: none;">{email}</a></td>
							</tr>
							<tr>
								<td class="label">Mobile Number:</td>
								<td class="value"><a href="tel:{phone}" style="color: #0284c7; text-decoration: none;">{phone}</a></td>
							</tr>
							<tr>
								<td class="label">Hiring Requirement:</td>
								<td class="value">{hiring_requirement}</td>
							</tr>
							<tr>
								<td class="label">Number of Positions:</td>
								<td class="value">{positions}</td>
							</tr>
							<tr>
								<td class="label">Required Skills &amp; Tech Stack:</td>
								<td class="value">{skills}</td>
							</tr>
							<tr>
								<td class="label">Source:</td>
								<td class="value">{source_name}</td>
							</tr>
							<tr>
								<td class="label">Source Website:</td>
								<td class="value"><a href="{source_website}" style="color: #0284c7; text-decoration: none;">{source_website}</a></td>
							</tr>
							{f'<tr><td class="label">Page URL:</td><td class="value"><a href="{page_url}" style="color: #0284c7; text-decoration: none;">{page_url}</a></td></tr>' if page_url else ''}
						</table>

						<div class="message-box">
							<div class="message-title">Additional Details / Role Brief</div>
							<p class="message-text">{message}</p>
						</div>

						<div class="button-wrap">
							<a href="{booking_hub_url}" class="view-button" target="_blank">View in CRM Booking Hub</a>
						</div>
					</div>
					<div class="footer">
						This is an automated notification from Smrikaam CRM Booking Hub.
					</div>
				</div>
			</body>
			</html>
			"""
		else:
			subject = NOTIFICATION_SUBJECT
			appointment_date = getattr(booking_doc, "appointment_date", None)
			if appointment_date:
				try:
					formatted_date = frappe.utils.format_date(appointment_date, "medium")
				except Exception:
					formatted_date = str(appointment_date)
			else:
				formatted_date = "Not specified"

			appointment_time = (getattr(booking_doc, "appointment_time", None) or "").strip() or "Not specified"
			timezone_str = (getattr(booking_doc, "timezone", None) or "UTC").strip()
			preferred_datetime = f"{formatted_date} at {appointment_time} ({timezone_str})"
			interested_service = (getattr(booking_doc, "interested_service", None) or "").strip() or "General Inquiry"

			# Construct Responsive HTML Email Content for Book a Call
			html_message = f"""
			<!DOCTYPE html>
			<html>
			<head>
				<meta charset="utf-8">
				<style>
					body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; color: #1f2937; margin: 0; padding: 0; }}
					.container {{ max-width: 600px; margin: 20px auto; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden; background: #ffffff; }}
					.header {{ background-color: #111827; color: #ffffff; padding: 24px; text-align: left; }}
					.header h2 {{ margin: 0; font-size: 20px; font-weight: 600; color: #ffffff; }}
					.header p {{ margin: 6px 0 0 0; font-size: 14px; color: #9ca3af; }}
					.content {{ padding: 24px; }}
					.booking-ref-box {{ background: #f3f4f6; border-left: 4px solid #3b82f6; padding: 12px 16px; margin-bottom: 20px; border-radius: 0 4px 4px 0; }}
					.booking-ref-box strong {{ font-size: 15px; color: #1e3a8a; }}
					.details-table {{ width: 100%; border-collapse: collapse; margin-bottom: 20px; }}
					.details-table td {{ padding: 10px 0; border-bottom: 1px solid #f3f4f6; vertical-align: top; font-size: 14px; }}
					.details-table td.label {{ width: 35%; color: #6b7280; font-weight: 500; }}
					.details-table td.value {{ width: 65%; color: #111827; font-weight: 600; }}
					.message-box {{ background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; padding: 16px; margin: 16px 0; }}
					.message-title {{ font-size: 13px; font-weight: 600; text-transform: uppercase; color: #6b7280; margin-bottom: 8px; }}
					.message-text {{ font-size: 14px; color: #374151; white-space: pre-wrap; margin: 0; }}
					.button-wrap {{ text-align: center; margin: 28px 0 12px 0; }}
					.view-button {{ display: inline-block; background-color: #2563eb; color: #ffffff !important; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: 600; font-size: 14px; }}
					.footer {{ background: #f9fafb; border-top: 1px solid #e5e7eb; padding: 16px 24px; font-size: 12px; color: #9ca3af; text-align: center; }}
				</style>
			</head>
			<body>
				<div class="container">
					<div class="header">
						<h2>New Book a Call Request</h2>
						<p>Smrikaam Technologies – Website Lead Notification</p>
					</div>
					<div class="content">
						<div class="booking-ref-box">
							<div>Booking Reference ID:</div>
							<strong>{booking_ref}</strong>
						</div>

						<table class="details-table">
							<tr>
								<td class="label">Customer Name:</td>
								<td class="value">{customer_name}</td>
							</tr>
							<tr>
								<td class="label">Email Address:</td>
								<td class="value"><a href="mailto:{email}" style="color: #2563eb; text-decoration: none;">{email}</a></td>
							</tr>
							<tr>
								<td class="label">Phone Number:</td>
								<td class="value"><a href="tel:{phone}" style="color: #2563eb; text-decoration: none;">{phone}</a></td>
							</tr>
							<tr>
								<td class="label">Company Name:</td>
								<td class="value">{company_name}</td>
							</tr>
							<tr>
								<td class="label">Preferred Date & Time:</td>
								<td class="value">{preferred_datetime}</td>
							</tr>
							<tr>
								<td class="label">Interested Service:</td>
								<td class="value">{interested_service}</td>
							</tr>
							<tr>
								<td class="label">Source:</td>
								<td class="value">{source_name}</td>
							</tr>
							{f'<tr><td class="label">Page URL:</td><td class="value"><a href="{page_url}" style="color: #2563eb; text-decoration: none;">{page_url}</a></td></tr>' if page_url else ''}
						</table>

						<div class="message-box">
							<div class="message-title">Meeting Purpose / Message</div>
							<p class="message-text">{message}</p>
						</div>

						<div class="button-wrap">
							<a href="{booking_hub_url}" class="view-button" target="_blank">View in CRM Booking Hub</a>
						</div>
					</div>
					<div class="footer">
						This is an automated notification from Smrikaam CRM Booking Hub.
					</div>
				</div>
			</body>
			</html>
			"""

		# 4. Dispatch Email via Frappe Email Queue
		frappe.sendmail(
			recipients=recipients,
			subject=subject,
			message=html_message,
			reference_doctype="Website Booking",
			reference_name=booking_doc.name,
			is_notification=True,
			add_unsubscribe_link=0,
			now=False,
		)

	except Exception:
		# Email failure must NEVER interrupt or roll back booking creation
		frappe.log_error(
			title=f"Booking notification email failed for {getattr(booking_doc, 'name', 'unknown')}",
			message=frappe.get_traceback(),
		)


def send_booking_notification(booking_doc, source_doc):
	"""
	Generates CRM notifications for authorized users when a new booking arrives.
	Avoids duplicate notifications.
	"""
	# Send email notification to smrikaam@gmail.com and sam.walker@smrikaam.com
	send_booking_email_notification(booking_doc, source_doc)

	# Target recipients: Sales Managers & System Managers
	recipients = frappe.get_all(
		"Has Role",
		filters={"role": ["in", ["Sales Manager", "System Manager"]], "parenttype": "User"},
		fields=["parent as user"],
		distinct=True,
	)

	recipient_users = {r["user"] for r in recipients if r["user"] not in ["Administrator", "Guest"]}
	# Fallback if no specific role found
	if not recipient_users:
		recipient_users = {"Administrator"}

	sub_type = getattr(booking_doc, "submission_type", None) or "Book a Call"
	src_name = (
		getattr(source_doc, "source_name", None)
		or getattr(booking_doc, "source_name", None)
		or "Website"
	)

	if sub_type == "Talent Shortlist Enquiry":
		notification_text = _("New Talent Shortlist Enquiry from <b>{0}</b> ({1}) via <b>{2}</b>").format(
			booking_doc.customer_name, booking_doc.company_name or "N/A", src_name
		)
	else:
		notification_text = _("New appointment booking from <b>{0}</b> via <b>{1}</b>").format(
			booking_doc.customer_name, src_name
		)

	for user in recipient_users:
		# Idempotency: Avoid duplicate notification for same booking
		if frappe.db.exists(
			"CRM Notification",
			{
				"to_user": user,
				"reference_doctype": "Website Booking",
				"reference_name": booking_doc.name,
			},
		):
			continue

		try:
			notif = frappe.new_doc("CRM Notification")
			notif.to_user = user
			notif.from_user = "Administrator"
			notif.type = "Assignment"
			notif.notification_text = notification_text
			notif.reference_doctype = "Website Booking"
			notif.reference_name = booking_doc.name
			notif.read = 0
			notif.insert(ignore_permissions=True)
		except Exception:
			frappe.log_error(f"Failed to send booking notification to {user}", "Booking Hub")
