# Copyright (c) 2026, Smrikaam and contributors
# For license information, please see license.txt

import re

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import now_datetime, validate_email_address

ALLOWED_APPLICATION_STATUSES = (
	"Applied",
	"Shortlisted",
	"Under Review",
	"Interview",
	"Selected",
	"Rejected",
)


class CandidateApplication(Document):
	def validate(self):
		self.normalize_and_validate_fields()
		self.protect_sensitive_fields()

	def normalize_and_validate_fields(self):
		if self.applicant_name:
			self.applicant_name = self.applicant_name.strip()
		if self.email:
			self.email = self.email.strip().lower()
			validate_email_address(self.email, throw=True)
		if self.phone:
			self.phone = self.phone.strip()
			digits = re.sub(r"\D", "", self.phone)
			if len(digits) < 7 or len(digits) > 20:
				frappe.throw(_("Please provide a valid phone number."))

		for field in (
			"current_location",
			"preferred_job_function",
			"preferred_industry",
			"experience",
			"source_website",
			"source_type",
		):
			val = getattr(self, field, None)
			if isinstance(val, str):
				setattr(self, field, val.strip())

		if not self.application_status:
			self.application_status = "Applied"
		elif self.application_status not in ALLOWED_APPLICATION_STATUSES:
			frappe.throw(_("Invalid application status: {0}").format(self.application_status))

		if not self.submitted_on:
			self.submitted_on = now_datetime()

		if not self.source_type:
			self.source_type = "Careers Page"

		# Ensure resume URL, if set, is never a public /files/ URL
		if self.resume and self.resume.startswith("/files/"):
			frappe.throw(_("Candidate resume must be stored as a private file."))

	def protect_sensitive_fields(self):
		if self.is_new():
			return

		roles = set(frappe.get_roles(frappe.session.user))
		if "System Manager" in roles or "Administrator" == frappe.session.user:
			return

		previous = self.get_doc_before_save()
		if not previous:
			return

		for field in ("source_website", "source_type", "submitted_on"):
			if getattr(self, field, None) != getattr(previous, field, None):
				setattr(self, field, getattr(previous, field, None))
