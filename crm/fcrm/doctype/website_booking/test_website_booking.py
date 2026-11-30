# Copyright (c) 2026, Smrikaam and Contributors
# See license.txt

from unittest.mock import patch
from email.header import decode_header, make_header
import email
import frappe
from crm.tests import CRMTestCase as FrappeTestCase
from crm.api.booking_hub import (
	create_booking,
	send_booking_email_notification,
	NOTIFICATION_RECIPIENTS,
	NOTIFICATION_RECIPIENT,
	NOTIFICATION_SUBJECT,
)


class TestWebsiteBooking(FrappeTestCase):
	def setUp(self):
		frappe.set_user("Administrator")
		if frappe.db.exists("Website Booking Source", "src_smrikaam"):
			source = frappe.get_doc("Website Booking Source", "src_smrikaam")
		else:
			existing = frappe.get_all("Website Booking Source", limit=1)
			if existing:
				source = frappe.get_doc("Website Booking Source", existing[0].name)
			else:
				source = frappe.new_doc("Website Booking Source")
				source.source_id = "src_smrikaam_test"
				source.source_name = "Smrikaam"
				source.domain = "test-smrikaam.com"
				source.is_active = 1
				source.insert(ignore_permissions=True)

		api_key, raw_secret = source.generate_credentials()
		source.is_active = 1
		source.save(ignore_permissions=True)
		self.source = source
		self.raw_secret = raw_secret
		# Clear memory cache
		frappe.cache().delete_keys("booking_email_notif_*")

	def tearDown(self):
		frappe.set_user("Administrator")

	def test_booking_creation_enqueues_email_notification(self):
		"""Test that creating a booking via create_booking API enqueues an email to both smrikaam@gmail.com and sam.walker@smrikaam.com with all details."""
		booking_ref = f"BK-TEST-{frappe.generate_hash(length=8).upper()}"
		res = create_booking(
			source_id=self.source.name,
			api_key=self.source.api_key,
			api_secret=self.raw_secret,
			booking_reference=booking_ref,
			customer_name="Aditya Sharma",
			email="aditya@example.com",
			phone="+91 98765 43210",
			company_name="Apex Global Technologies",
			appointment_date="2026-12-10",
			appointment_time="03:30 PM",
			timezone="Asia/Kolkata",
			interested_service="AI & Full-stack Engineering",
			message="Looking to discuss dedicated engineering team for CRM integration.",
			page_url="https://smrikaam.com/book-call",
		)

		self.assertEqual(res.get("status"), "success")
		booking_id = res.get("booking_id")
		self.assertTrue(frappe.db.exists("Website Booking", booking_id))

		# Verify Email Queue records: single Email Queue job with both recipients
		queue_records = frappe.db.sql(
			"""
			SELECT eq.name, eq.message, eqr.recipient
			FROM `tabEmail Queue` eq
			JOIN `tabEmail Queue Recipient` eqr ON eqr.parent = eq.name
			WHERE eq.reference_doctype = 'Website Booking'
			  AND eq.reference_name = %s
			""",
			(booking_id,),
			as_dict=True,
		)

		self.assertEqual(len(queue_records), 2)
		eq_names = {r["name"] for r in queue_records}
		self.assertEqual(len(eq_names), 1)  # Sent in a single Email Queue job

		recipients = {r["recipient"] for r in queue_records}
		self.assertEqual(recipients, {"smrikaam@gmail.com", "sam.walker@smrikaam.com"})

		# Verify all required booking details are present in the email content
		msg = queue_records[0]["message"]
		msg_obj = email.message_from_string(msg)
		decoded_subject = str(make_header(decode_header(msg_obj["Subject"])))
		self.assertEqual(decoded_subject, NOTIFICATION_SUBJECT)
		self.assertIn("Aditya Sharma", msg)
		self.assertIn("aditya@example.com", msg)
		self.assertIn("+91 98765 43210", msg)
		self.assertIn("Apex Global Technologies", msg)
		self.assertIn("03:30 PM", msg)
		self.assertIn("Asia/Kolkata", msg)
		self.assertIn("AI & Full-stack Engineering", msg)
		self.assertIn("Looking to discuss dedicated engineering team for CRM integration.", msg)
		self.assertIn(booking_ref, msg)

	def test_duplicate_email_prevention(self):
		"""Test that multiple calls for the same booking do not produce duplicate email queue records."""
		booking_ref = f"BK-TEST-DUP-{frappe.generate_hash(length=8).upper()}"
		res = create_booking(
			source_id=self.source.name,
			api_key=self.source.api_key,
			api_secret=self.raw_secret,
			booking_reference=booking_ref,
			customer_name="Priya Patel",
			email="priya@example.com",
			phone="+91 91234 56789",
			appointment_date="2026-12-15",
			appointment_time="11:00 AM",
			message="Introductory call.",
		)
		self.assertEqual(res.get("status"), "success")
		booking_id = res.get("booking_id")
		booking_doc = frappe.get_doc("Website Booking", booking_id)

		# Explicitly trigger send_booking_email_notification a second and third time
		send_booking_email_notification(booking_doc, self.source)
		send_booking_email_notification(booking_doc, self.source)

		# Verify only 1 email queue job exists for this booking
		eq_count = frappe.db.sql(
			"""
			SELECT COUNT(DISTINCT eq.name) FROM `tabEmail Queue` eq
			WHERE eq.reference_doctype = 'Website Booking'
			  AND eq.reference_name = %s
			""",
			(booking_id,),
		)[0][0]

		self.assertEqual(eq_count, 1)

		# Verify exactly 2 recipient entries exist (one for each recipient)
		recipient_count = frappe.db.sql(
			"""
			SELECT COUNT(*) FROM `tabEmail Queue` eq
			JOIN `tabEmail Queue Recipient` eqr ON eqr.parent = eq.name
			WHERE eq.reference_doctype = 'Website Booking'
			  AND eq.reference_name = %s
			""",
			(booking_id,),
		)[0][0]

		self.assertEqual(recipient_count, 2)

	def test_email_failure_does_not_break_booking_creation(self):
		"""Test that SMTP or email exceptions do not abort booking creation, and an error is logged."""
		booking_ref = f"BK-TEST-FAIL-{frappe.generate_hash(length=8).upper()}"

		with patch("frappe.sendmail", side_effect=Exception("Simulated SMTP Server Down")):
			res = create_booking(
				source_id=self.source.name,
				api_key=self.source.api_key,
				api_secret=self.raw_secret,
				booking_reference=booking_ref,
				customer_name="Rohan Verma",
				email="rohan@example.com",
				phone="+91 99887 76655",
				appointment_date="2026-12-18",
				appointment_time="04:00 PM",
				message="Discuss partnership.",
			)

		# Booking must still succeed
		self.assertEqual(res.get("status"), "success")
		booking_id = res.get("booking_id")
		self.assertTrue(frappe.db.exists("Website Booking", booking_id))

		# Booking record exists with correct details
		doc = frappe.get_doc("Website Booking", booking_id)
		self.assertEqual(doc.customer_name, "Rohan Verma")
		self.assertEqual(doc.booking_status, "New")

		# Error log was created
		error_logs = frappe.get_all(
			"Error Log",
			filters={"method": ["like", "%Booking notification email failed%"]},
			fields=["name", "method"],
		)
		self.assertGreaterEqual(len(error_logs), 1)

	def test_booking_creation_via_doc_insert_enqueues_email(self):
		"""Test that creating a Website Booking document directly (Desk / script) also triggers email notification."""
		booking_ref = f"BK-DOC-{frappe.generate_hash(length=8).upper()}"
		doc = frappe.get_doc(
			{
				"doctype": "Website Booking",
				"booking_reference": booking_ref,
				"source": self.source.name,
				"customer_name": "Meera Nair",
				"email": "meera@example.com",
				"phone": "+91 88776 65544",
				"company_name": "Nair Systems",
				"appointment_date": "2026-12-20",
				"appointment_time=" : "01:00 PM",
				"appointment_time": "01:00 PM",
				"message": "Consulting consultation.",
			}
		).insert(ignore_permissions=True)

		queue_records = frappe.db.sql(
			"""
			SELECT eq.name, eqr.recipient FROM `tabEmail Queue` eq
			JOIN `tabEmail Queue Recipient` eqr ON eqr.parent = eq.name
			WHERE eq.reference_doctype = 'Website Booking'
			  AND eq.reference_name = %s
			""",
			(doc.name,),
			as_dict=True,
		)

		self.assertEqual(len(queue_records), 2)
		eq_names = {r["name"] for r in queue_records}
		self.assertEqual(len(eq_names), 1)

		recipients = {r["recipient"] for r in queue_records}
		self.assertEqual(recipients, {"smrikaam@gmail.com", "sam.walker@smrikaam.com"})
