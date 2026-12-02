# Copyright (c) 2026, Smrikaam and contributors
# For license information, please see license.txt

import datetime
import hashlib
import io
import os
import re
import zipfile

import frappe
from frappe import _
from frappe.utils import now_datetime, validate_email_address
from frappe.utils.file_manager import save_file

from crm.api.booking_hub import clean_domain_string


MAX_RESUME_SIZE_BYTES = 5 * 1024 * 1024  # 5 MB
ALLOWED_RESUME_EXTENSIONS = {".pdf", ".doc", ".docx"}
ALLOWED_RESUME_MIME_TYPES = {
	"application/pdf",
	"application/x-pdf",
	"application/msword",
	"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	"application/octet-stream",
}
ALLOWED_APPLICATION_STATUSES = (
	"Applied",
	"Shortlisted",
	"Under Review",
	"Interview",
	"Selected",
	"Rejected",
)

APPROVED_WORKFORCE_DOMAINS = {
	"smrikaamworkforce.com",
	"staffing-service.vercel.app",
	"smrikaam.com",
	"bitxhift.com",
	"localhost",
	"127.0.0.1",
}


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


def _is_domain_allowed(domain_str):
	cleaned = clean_domain_string(domain_str)
	if not cleaned:
		return False
	for allowed in APPROVED_WORKFORCE_DOMAINS:
		if cleaned == allowed or cleaned.endswith("." + allowed):
			return True
	return False


def _setup_cors_headers():
	origin = _get_header("Origin")
	if not origin:
		return
	if _is_domain_allowed(origin):
		frappe.local.allow_cors = [origin]


def _sanitize_filename(filename):
	if not filename:
		return ""
	base = os.path.basename(str(filename).replace("\\", "/")).strip()
	base = base.replace("\x00", "")
	# Keep only safe characters
	name_part, ext = os.path.splitext(base)
	safe_name = re.sub(r"[^A-Za-z0-9._-]+", "_", name_part).strip("._-") or "resume"
	return f"{safe_name[:100]}{ext.lower()}"


def validate_resume_file(filename, content, content_type=None):
	"""
	Validates resume extension, MIME type, file size (<= 5 MB), and actual magic bytes/content.
	Returns (safe_filename, extension). Raises frappe.ValidationError on invalid files.
	"""
	safe_filename = _sanitize_filename(filename)
	if not safe_filename:
		frappe.throw(_("Resume filename is missing or invalid."), frappe.ValidationError)

	_base_name, ext = os.path.splitext(safe_filename)
	ext = ext.lower()
	if ext not in ALLOWED_RESUME_EXTENSIONS:
		frappe.throw(
			_("Unsupported file format. Only PDF, DOC, and DOCX files are allowed."),
			frappe.ValidationError,
		)

	if content_type:
		norm_mime = str(content_type).split(";")[0].strip().lower()
		if norm_mime and norm_mime not in ALLOWED_RESUME_MIME_TYPES:
			frappe.throw(
				_("Unsupported file MIME type. Only PDF, DOC, and DOCX files are allowed."),
				frappe.ValidationError,
			)

	if not content or not isinstance(content, bytes | bytearray):
		frappe.throw(_("Uploaded resume file is empty."), frappe.ValidationError)

	if len(content) > MAX_RESUME_SIZE_BYTES:
		frappe.throw(
			_("Resume file exceeds the maximum allowed size of 5 MB."),
			frappe.ValidationError,
		)

	# Validate actual file magic bytes / structure
	if ext == ".pdf":
		if not content.startswith(b"%PDF-"):
			frappe.throw(frappe._("Invalid PDF file content."), frappe.ValidationError)
		try:
			from pypdf import PdfReader

			PdfReader(io.BytesIO(content))
		except Exception:
			frappe.throw(frappe._("Malformed or corrupted PDF file."), frappe.ValidationError)
	elif ext == ".doc":
		if not content.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
			frappe.throw(_("Invalid DOC file content."), frappe.ValidationError)
	elif ext == ".docx":
		if not content.startswith(b"PK\x03\x04"):
			frappe.throw(_("Invalid DOCX file content."), frappe.ValidationError)
		try:
			with zipfile.ZipFile(io.BytesIO(content)) as zf:
				names = set(zf.namelist())
				if "word/document.xml" not in names or "[Content_Types].xml" not in names:
					frappe.throw(_("Malformed DOCX archive structure."), frappe.ValidationError)
		except frappe.ValidationError:
			raise
		except Exception:
			frappe.throw(_("Malformed or corrupted DOCX file."), frappe.ValidationError)

	return safe_filename, ext


def _extract_uploaded_resume(kwargs):
	"""
	Extracts (filename, content_bytes, content_type) from multipart/form-data request or kwargs.
	"""
	if getattr(frappe, "request", None) and getattr(frappe.request, "files", None):
		file_storage = frappe.request.files.get("resume")
		if file_storage:
			filename = getattr(file_storage, "filename", None)
			content_type = getattr(file_storage, "content_type", None) or getattr(
				file_storage, "mimetype", None
			)
			# Read at most MAX_RESUME_SIZE_BYTES + 1 to enforce limit safely
			stream = getattr(file_storage, "stream", None) or file_storage
			if hasattr(stream, "seek"):
				stream.seek(0)
			content = stream.read(MAX_RESUME_SIZE_BYTES + 1)
			return filename, content, content_type

	# Fallback for unit tests passing a dict or tuple in kwargs
	resume_arg = kwargs.get("resume")
	if isinstance(resume_arg, dict):
		return (
			resume_arg.get("filename"),
			resume_arg.get("content"),
			resume_arg.get("content_type"),
		)
	return None, None, None


@frappe.whitelist(allow_guest=True, methods=["POST"])  # nosemgrep: guest-whitelisted-method
def submit_application(**kwargs):
	"""
	Publicly accessible endpoint for Smrikaam Workforce Careers page
	to submit Candidate Applications with a private resume attachment.
	"""
	# Handle CORS preflight OPTIONS request
	if getattr(frappe, "request", None) and frappe.request.method == "OPTIONS":
		_setup_cors_headers()
		return {"status": "ok"}

	_setup_cors_headers()

	# Reject oversized payloads early if Content-Length exceeds 6 MB
	if getattr(frappe, "request", None) and getattr(frappe.request, "content_length", None):
		if frappe.request.content_length > (MAX_RESUME_SIZE_BYTES + 1024 * 1024):
			_set_status(400)
			return {
				"status": "error",
				"error_code": "FILE_TOO_LARGE",
				"message": _("Resume file exceeds the maximum allowed size of 5 MB."),
			}

	# Extract form fields
	params = {}
	if hasattr(frappe.local, "form_dict") and frappe.local.form_dict:
		params.update(frappe.local.form_dict)
	if getattr(frappe, "request", None) and getattr(frappe.request, "form", None):
		for k in frappe.request.form:
			params[k] = frappe.request.form.get(k)
	params.update(kwargs)

	# Origin / Domain validation (never require API secrets in frontend JS)
	request_domain = (
		_get_header("X-Request-Domain")
		or _get_header("Origin")
		or _get_header("Referer")
		or params.get("request_domain")
		or params.get("source_website")
		or ""
	)
	if not request_domain:
		_set_status(401)
		return {
			"status": "error",
			"error_code": "UNAUTHORIZED",
			"message": _("Missing request origin domain."),
		}

	if not _is_domain_allowed(request_domain):
		_set_status(403)
		return {
			"status": "error",
			"error_code": "DOMAIN_MISMATCH",
			"message": _("Request origin is not authorized to submit applications."),
		}

	# Rate limiting (max 60 submissions per minute per origin/IP)
	client_ip = getattr(frappe.local, "request_ip", None) or "unknown"
	cache = frappe.cache()
	rate_key = f"rate_limit_cand_app_{client_ip}"
	current_hits = cache.get_value(rate_key) or 0
	if current_hits >= 60:
		_set_status(429)
		return {
			"status": "error",
			"error_code": "RATE_LIMIT_EXCEEDED",
			"message": _("Too many requests. Please try again later."),
		}
	cache.set_value(rate_key, current_hits + 1, expires_in_sec=60)

	# Normalize fields (snake_case & camelCase)
	applicant_name = (
		params.get("applicant_name") or params.get("full_name") or params.get("fullName") or ""
	).strip()
	email = (params.get("email") or "").strip().lower()
	phone = (params.get("phone") or params.get("mobile") or "").strip()
	current_location = (
		params.get("current_location") or params.get("currentLocation") or ""
	).strip()
	preferred_job_function = (
		params.get("preferred_job_function") or params.get("preferredJobFunction") or ""
	).strip()
	preferred_industry = (
		params.get("preferred_industry") or params.get("preferredIndustry") or ""
	).strip()
	experience = (params.get("experience") or "").strip()
	additional_information = (
		params.get("additional_information") or params.get("additionalInformation") or ""
	).strip()
	source_website = (
		params.get("source_website")
		or params.get("sourceWebsite")
		or "https://www.smrikaamworkforce.com/"
	).strip()

	# Validate mandatory text fields
	missing_fields = []
	for field_name, value in (
		("applicant_name", applicant_name),
		("email", email),
		("phone", phone),
		("current_location", current_location),
		("preferred_job_function", preferred_job_function),
		("preferred_industry", preferred_industry),
		("experience", experience),
	):
		if not value:
			missing_fields.append(field_name)

	filename, content, content_type = _extract_uploaded_resume(kwargs)
	if not filename or content is None:
		missing_fields.append("resume")

	if missing_fields:
		_set_status(400)
		return {
			"status": "error",
			"error_code": "MISSING_REQUIRED_FIELDS",
			"message": _("Missing mandatory fields: {0}").format(", ".join(missing_fields)),
		}

	# Validate email & phone
	try:
		validate_email_address(email, throw=True)
	except Exception:
		_set_status(400)
		return {
			"status": "error",
			"error_code": "INVALID_EMAIL",
			"message": _("Invalid email address format."),
		}

	phone_digits = re.sub(r"\D", "", phone)
	if len(phone_digits) < 7 or len(phone_digits) > 20:
		_set_status(400)
		return {
			"status": "error",
			"error_code": "INVALID_PHONE",
			"message": _("Invalid phone number format."),
		}

	# Validate resume file
	try:
		safe_filename, _ext = validate_resume_file(filename, content, content_type)
	except frappe.ValidationError as exc:
		_set_status(400)
		msg = str(exc)
		err_code = "FILE_TOO_LARGE" if "5 MB" in msg else "INVALID_RESUME_FILE"
		return {
			"status": "error",
			"error_code": err_code,
			"message": msg,
		}

	# Duplicate submission protection (30-second hash window + recent DB check)
	dedup_hash = hashlib.sha256(
		f"{email}:{phone}:{preferred_job_function}:{safe_filename}".encode("utf-8")
	).hexdigest()
	dedup_key = f"cand_app_dedup_{dedup_hash}"
	if cache.get_value(dedup_key):
		_set_status(409)
		return {
			"status": "error",
			"error_code": "DUPLICATE_SUBMISSION",
			"message": _(
				"A duplicate application was recently received. Please wait a moment before resubmitting."
			),
		}

	cutoff = now_datetime() - datetime.timedelta(seconds=60)
	existing_recent = frappe.db.exists(
		"Candidate Application",
		{
			"email": email,
			"preferred_job_function": preferred_job_function,
			"submitted_on": [">=", cutoff],
		},
	)
	if existing_recent:
		_set_status(409)
		return {
			"status": "error",
			"error_code": "DUPLICATE_SUBMISSION",
			"message": _(
				"An application with this email and job function was just submitted."
			),
			"application_id": existing_recent,
		}

	cache.set_value(dedup_key, 1, expires_in_sec=30)

	# Create Candidate Application and attach private resume file safely
	app_doc = None
	file_doc = None
	try:
		app_doc = frappe.new_doc("Candidate Application")
		app_doc.applicant_name = applicant_name[:140]
		app_doc.email = email[:140]
		app_doc.phone = phone[:40]
		app_doc.current_location = current_location[:140]
		app_doc.preferred_job_function = preferred_job_function[:140]
		app_doc.preferred_industry = preferred_industry[:140]
		app_doc.experience = experience[:80]
		app_doc.additional_information = additional_information[:2000]
		app_doc.application_status = "Applied"
		app_doc.source_website = source_website[:255]
		app_doc.source_type = "Careers Page"
		app_doc.submitted_on = now_datetime()
		app_doc.insert(ignore_permissions=True)

		file_doc = save_file(
			safe_filename,
			content,
			"Candidate Application",
			app_doc.name,
			is_private=1,
		)
		if not file_doc or not getattr(file_doc, "file_url", None):
			raise RuntimeError("Private file attachment did not return a file URL.")

		app_doc.db_set("resume", file_doc.file_url, update_modified=False)
	except Exception:
		# Clean up any orphaned records on failure
		frappe.db.rollback()
		if file_doc and getattr(file_doc, "name", None):
			try:
				frappe.delete_doc("File", file_doc.name, ignore_permissions=True, force=True)
			except Exception:
				pass
		if app_doc and getattr(app_doc, "name", None):
			try:
				frappe.delete_doc(
					"Candidate Application", app_doc.name, ignore_permissions=True, force=True
				)
			except Exception:
				pass
		frappe.log_error(
			title="Candidate Application submission failed",
			message=frappe.get_traceback(),
		)
		_set_status(500)
		return {
			"status": "error",
			"error_code": "SUBMISSION_FAILED",
			"message": _("Unable to process your application right now. Please try again later."),
		}

	# Trigger non-blocking CRM in-app notification
	try:
		send_candidate_application_notification(app_doc)
	except Exception:
		frappe.log_error(
			title=f"Candidate application notification error for {app_doc.name}",
			message=frappe.get_traceback(),
		)

	return {
		"status": "success",
		"message": _("Your application has been submitted successfully."),
		"application_id": app_doc.name,
		"application_status": app_doc.application_status,
		"submitted_on": str(app_doc.submitted_on),
	}


def send_candidate_application_notification(app_doc):
	"""
	Creates CRM in-app notifications for Sales Managers & System Managers.
	Idempotent and non-blocking.
	"""
	try:
		if not app_doc or not getattr(app_doc, "name", None):
			return

		recipients = frappe.get_all(
			"Has Role",
			filters={"role": ["in", ["Sales Manager", "System Manager"]], "parenttype": "User"},
			fields=["parent as user"],
			distinct=True,
		)
		recipient_users = {
			r["user"] for r in recipients if r["user"] not in ["Administrator", "Guest"]
		}
		if not recipient_users:
			recipient_users = {"Administrator"}

		notification_text = _(
			"New Candidate Application <b>{0}</b> from <b>{1}</b> for <b>{2}</b>"
		).format(
			frappe.utils.escape_html(app_doc.name),
			frappe.utils.escape_html(app_doc.applicant_name),
			frappe.utils.escape_html(app_doc.preferred_job_function),
		)

		for user in recipient_users:
			if frappe.db.exists(
				"CRM Notification",
				{
					"to_user": user,
					"reference_doctype": "Candidate Application",
					"reference_name": app_doc.name,
				},
			):
				continue

			try:
				notif = frappe.new_doc("CRM Notification")
				notif.to_user = user
				notif.from_user = "Administrator"
				notif.type = "Assignment"
				notif.notification_text = notification_text
				notif.reference_doctype = "Candidate Application"
				notif.reference_name = app_doc.name
				notif.read = 0
				notif.insert(ignore_permissions=True)
			except Exception:
				frappe.log_error(
					f"Failed to send candidate application notification to {user}",
					"Candidate Application",
				)
	except Exception:
		frappe.log_error(
			title=f"Candidate application notification error for {getattr(app_doc, 'name', 'unknown')}",
			message=frappe.get_traceback(),
		)


def _require_crm_permission(ptype="read", doc=None):
	if not frappe.session.user or frappe.session.user == "Guest":
		frappe.throw(_("Authentication required."), frappe.PermissionError)
	if not frappe.has_permission("Candidate Application", ptype=ptype, doc=doc):
		frappe.throw(_("Not permitted to access Candidate Applications."), frappe.PermissionError)


@frappe.whitelist()
def get_candidate_applications(
	application_status: str | None = None,
	search: str | None = None,
	start: int = 0,
	page_length: int = 20,
	sort_by: str = "submitted_on",
	sort_order: str = "desc",
):
	"""
	Authenticated server-side paginated list of Candidate Applications.
	"""
	_require_crm_permission("read")

	start = max(int(start or 0), 0)
	page_length = min(max(int(page_length or 20), 1), 100)

	valid_sort_fields = {
		"submitted_on",
		"creation",
		"applicant_name",
		"email",
		"application_status",
		"preferred_job_function",
		"preferred_industry",
	}
	if sort_by not in valid_sort_fields:
		sort_by = "submitted_on"
	sort_order = "desc" if str(sort_order).lower() == "desc" else "asc"

	filters = {}
	if application_status and application_status != "all":
		filters["application_status"] = application_status

	or_filters = []
	if search and search.strip():
		s = f"%{search.strip()}%"
		or_filters = [
			["Candidate Application", "applicant_name", "like", s],
			["Candidate Application", "email", "like", s],
			["Candidate Application", "name", "like", s],
			["Candidate Application", "preferred_job_function", "like", s],
		]

	if or_filters:
		total_count = len(
			frappe.get_all(
				"Candidate Application",
				filters=filters,
				or_filters=or_filters,
				pluck="name",
			)
		)
	else:
		total_count = frappe.db.count("Candidate Application", filters=filters)

	items = frappe.get_all(
		"Candidate Application",
		fields=[
			"name",
			"applicant_name",
			"email",
			"phone",
			"current_location",
			"preferred_job_function",
			"preferred_industry",
			"experience",
			"application_status",
			"source_website",
			"source_type",
			"submitted_on",
			"creation",
		],
		filters=filters,
		or_filters=or_filters if or_filters else None,
		order_by=f"{sort_by} {sort_order}",
		start=start,
		page_length=page_length,
	)

	status_counts = {
		"total": frappe.db.count("Candidate Application"),
		"Applied": frappe.db.count("Candidate Application", {"application_status": "Applied"}),
		"Shortlisted": frappe.db.count("Candidate Application", {"application_status": "Shortlisted"}),
		"Under Review": frappe.db.count("Candidate Application", {"application_status": "Under Review"}),
		"Interview": frappe.db.count("Candidate Application", {"application_status": "Interview"}),
		"Selected": frappe.db.count("Candidate Application", {"application_status": "Selected"}),
		"Rejected": frappe.db.count("Candidate Application", {"application_status": "Rejected"}),
	}

	return {
		"items": items,
		"total_count": total_count,
		"start": start,
		"page_length": page_length,
		"status_counts": status_counts,
	}


@frappe.whitelist()
def get_candidate_application_detail(application_id: str):
	"""
	Authenticated detail endpoint for a single Candidate Application.
	"""
	if not application_id:
		frappe.throw(_("Application ID is required."), frappe.ValidationError)

	_require_crm_permission("read")
	if not frappe.db.exists("Candidate Application", application_id):
		frappe.throw(_("Candidate Application not found."), frappe.DoesNotExistError)

	doc = frappe.get_doc("Candidate Application", application_id)
	_require_crm_permission("read", doc=doc)

	data = doc.as_dict()
	file_info = frappe.db.get_value(
		"File",
		{
			"attached_to_doctype": "Candidate Application",
			"attached_to_name": doc.name,
			"is_private": 1,
		},
		["name", "file_name", "file_size", "is_private"],
		as_dict=True,
	)
	data["resume_file"] = file_info or None
	return {"application": data}


@frappe.whitelist()
def update_application_status(application_id: str, status: str):
	"""
	Authenticated endpoint to update Candidate Application status.
	"""
	if not application_id:
		frappe.throw(_("Application ID is required."), frappe.ValidationError)
	if status not in ALLOWED_APPLICATION_STATUSES:
		frappe.throw(_("Invalid application status: {0}").format(status), frappe.ValidationError)

	_require_crm_permission("write")
	if not frappe.db.exists("Candidate Application", application_id):
		frappe.throw(_("Candidate Application not found."), frappe.DoesNotExistError)

	doc = frappe.get_doc("Candidate Application", application_id)
	_require_crm_permission("write", doc=doc)

	doc.application_status = status
	doc.save()

	return {
		"status": "success",
		"application_id": doc.name,
		"application_status": doc.application_status,
	}


@frappe.whitelist()
def download_resume(application_id: str, inline: int | str = 0):
	"""
	Authenticated-only endpoint to view or download a candidate's private resume.
	"""
	if not application_id:
		frappe.throw(_("Application ID is required."), frappe.ValidationError)

	_require_crm_permission("read")
	if not frappe.db.exists("Candidate Application", application_id):
		frappe.throw(_("Candidate Application not found."), frappe.DoesNotExistError)

	doc = frappe.get_doc("Candidate Application", application_id)
	_require_crm_permission("read", doc=doc)

	file_name = frappe.db.get_value(
		"File",
		{
			"attached_to_doctype": "Candidate Application",
			"attached_to_name": doc.name,
			"is_private": 1,
		},
		"name",
	)
	if not file_name:
		frappe.throw(_("Private resume attachment not found."), frappe.DoesNotExistError)

	file_doc = frappe.get_doc("File", file_name)
	content = file_doc.get_content()

	is_inline = str(inline) in ("1", "true", "True")
	frappe.local.response.filename = file_doc.file_name
	frappe.local.response.filecontent = content
	frappe.local.response.type = "download"
	frappe.local.response.display_content_as = "inline" if is_inline else "attachment"
