# Copyright (c) 2026, Smrikaam and Contributors
# See license.txt

import io
import zipfile
from unittest.mock import patch

import frappe
from crm.tests import CRMTestCase as FrappeTestCase
from crm.api.candidate_application import (
	MAX_RESUME_SIZE_BYTES,
	download_resume,
	get_candidate_application_detail,
	get_candidate_applications,
	submit_application,
	update_application_status,
)


def _make_pdf_bytes(size=1024):
	from pypdf import PdfWriter

	writer = PdfWriter()
	writer.add_blank_page(width=200, height=200)
	buf = io.BytesIO()
	writer.write(buf)
	pdf_bytes = buf.getvalue()
	if size > len(pdf_bytes):
		pad = b"\n%" + (b"0" * (size - len(pdf_bytes)))
		pdf_bytes = pdf_bytes + pad
	return pdf_bytes


def _make_doc_bytes():
	return b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + (b"\x00" * 512)


def _make_docx_bytes():
	buf = io.BytesIO()
	with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
		zf.writestr("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types></Types>')
		zf.writestr("word/document.xml", '<?xml version="1.0" encoding="UTF-8"?><w:document></w:document>')
	return buf.getvalue()


class TestCandidateApplication(FrappeTestCase):
	def setUp(self):
		frappe.set_user("Administrator")
		frappe.cache().delete_keys("cand_app_dedup_*")
		frappe.cache().delete_keys("rate_limit_cand_app_*")

	def tearDown(self):
		frappe.set_user("Administrator")

	def _submit(self, **overrides):
		payload = {
			"applicant_name": "Priya Sharma",
			"email": f"priya.{frappe.generate_hash(length=6)}@example.com",
			"phone": "+91 9876543210",
			"current_location": "Coimbatore",
			"preferred_job_function": "Full Stack Developer",
			"preferred_industry": "IT Services",
			"experience": "5 Years",
			"additional_information": "Available in 30 days.",
			"request_domain": "https://www.smrikaamworkforce.com",
			"source_website": "https://www.smrikaamworkforce.com/",
			"resume": {
				"filename": "priya_resume.pdf",
				"content": _make_pdf_bytes(),
				"content_type": "application/pdf",
			},
		}
		payload.update(overrides)
		return submit_application(**payload)

	def test_valid_pdf_application_and_private_storage_and_notification(self):
		before_bookings = frappe.db.count("Website Booking")
		res = self._submit()

		self.assertEqual(res.get("status"), "success")
		app_id = res.get("application_id")
		self.assertTrue(app_id)
		self.assertEqual(res.get("application_status"), "Applied")
		self.assertNotIn("resume", res)

		# Must NEVER create a Website Booking
		self.assertEqual(frappe.db.count("Website Booking"), before_bookings)

		doc = frappe.get_doc("Candidate Application", app_id)
		self.assertEqual(doc.applicant_name, "Priya Sharma")
		self.assertTrue(doc.resume.startswith("/private/files/"))

		# Private File linked to Candidate Application
		file_row = frappe.db.get_value(
			"File",
			{"attached_to_doctype": "Candidate Application", "attached_to_name": app_id},
			["is_private", "file_url"],
			as_dict=True,
		)
		self.assertIsNotNone(file_row)
		self.assertEqual(file_row.is_private, 1)

		# In-app CRM Notification created
		notif_exists = frappe.db.exists(
			"CRM Notification",
			{"reference_doctype": "Candidate Application", "reference_name": app_id},
		)
		self.assertTrue(notif_exists)

	def test_doc_and_docx_uploads(self):
		res_doc = self._submit(
			resume={
				"filename": "candidate.doc",
				"content": _make_doc_bytes(),
				"content_type": "application/msword",
			}
		)
		self.assertEqual(res_doc.get("status"), "success")

		res_docx = self._submit(
			resume={
				"filename": "candidate.docx",
				"content": _make_docx_bytes(),
				"content_type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
			}
		)
		self.assertEqual(res_docx.get("status"), "success")

	def test_missing_required_fields_and_invalid_inputs(self):
		for field in (
			"applicant_name",
			"email",
			"phone",
			"current_location",
			"preferred_job_function",
			"preferred_industry",
			"experience",
			"resume",
		):
			res = self._submit(**{field: "" if field != "resume" else None})
			self.assertEqual(res.get("status"), "error")
			self.assertEqual(res.get("error_code"), "MISSING_REQUIRED_FIELDS")

		res_email = self._submit(email="not-an-email")
		self.assertEqual(res_email.get("error_code"), "INVALID_EMAIL")

		res_phone = self._submit(phone="123")
		self.assertEqual(res_phone.get("error_code"), "INVALID_PHONE")

	def test_invalid_extension_content_and_size(self):
		res_ext = self._submit(
			resume={
				"filename": "malware.exe",
				"content": b"MZ\x90\x00",
				"content_type": "application/octet-stream",
			}
		)
		self.assertEqual(res_ext.get("error_code"), "INVALID_RESUME_FILE")

		# Spoofed PDF extension with non-PDF bytes
		res_content = self._submit(
			resume={
				"filename": "fake.pdf",
				"content": b"<html><script>alert(1)</script></html>",
				"content_type": "application/pdf",
			}
		)
		self.assertEqual(res_content.get("error_code"), "INVALID_RESUME_FILE")

		# Oversized > 5 MB
		res_size = self._submit(
			resume={
				"filename": "huge.pdf",
				"content": _make_pdf_bytes(MAX_RESUME_SIZE_BYTES + 1024),
				"content_type": "application/pdf",
			}
		)
		self.assertEqual(res_size.get("error_code"), "FILE_TOO_LARGE")

	def test_duplicate_submission_blocked(self):
		email = f"dup.{frappe.generate_hash(length=6)}@example.com"
		first = self._submit(email=email)
		self.assertEqual(first.get("status"), "success")

		second = self._submit(email=email)
		self.assertEqual(second.get("status"), "error")
		self.assertEqual(second.get("error_code"), "DUPLICATE_SUBMISSION")

	def test_access_control_and_status_update_and_resume_download(self):
		res = self._submit()
		app_id = res["application_id"]

		# Anonymous user denied list, detail, status update, and resume download
		frappe.set_user("Guest")
		with self.assertRaises(frappe.PermissionError):
			get_candidate_applications()
		with self.assertRaises(frappe.PermissionError):
			get_candidate_application_detail(app_id)
		with self.assertRaises(frappe.PermissionError):
			update_application_status(app_id, "Shortlisted")
		with self.assertRaises(frappe.PermissionError):
			download_resume(app_id)

		# Authorized CRM user allowed
		frappe.set_user("Administrator")
		listing = get_candidate_applications(search="Priya")
		self.assertTrue(any(row["name"] == app_id for row in listing["items"]))

		detail = get_candidate_application_detail(app_id)
		self.assertEqual(detail["application"]["name"], app_id)

		upd = update_application_status(app_id, "Shortlisted")
		self.assertEqual(upd["application_status"], "Shortlisted")

		download_resume(app_id, inline=1)
		self.assertEqual(frappe.local.response.type, "download")
		self.assertTrue(frappe.local.response.filecontent.startswith(b"%PDF-"))

	def test_notification_failure_does_not_block_submission(self):
		with patch(
			"crm.api.candidate_application.send_candidate_application_notification",
			side_effect=Exception("Notification error"),
		):
			# Notification helper catches its own exceptions; even if called directly, submission succeeds
			res = self._submit()
			self.assertEqual(res.get("status"), "success")
