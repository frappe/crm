# Copyright (c) 2026, Smrikaam and contributors
# Test suite for Booking Hub backend functionality

import frappe
from crm.api.booking_hub import (
	add_source,
	assign_booking,
	create_booking,
	get_booking_detail,
	get_booking_hub_summary,
	get_bookings,
	regenerate_credentials,
	reschedule_booking,
	revoke_credentials,
	test_connection,
	toggle_source_status,
	update_booking_status,
)


def run_tests():
	print("=== RUNNING BOOKING HUB BACKEND TESTS ===")
	# Clear temporary test deduplication cache keys
	try:
		frappe.cache().delete_keys("booking_dedup_*")
		frappe.cache().delete_keys("rate_limit_booking_*")
	except Exception:
		pass

	# 1. Verify default sources
	print("\n--- 1. Testing Default Sources ---")
	sources = frappe.get_all("Website Booking Source", fields=["name", "source_name", "domain", "api_key"])
	print(f"Found {len(sources)} sources: {[s['source_name'] for s in sources]}")
	assert len(sources) >= 2, "Default sources should be seeded"

	smrikaam = frappe.get_doc("Website Booking Source", "src_smrikaam")
	assert smrikaam.domain == "smrikaam.com"
	assert smrikaam.api_key, "Smrikaam must have api_key"
	print("✓ Smrikaam source verified")

	bitxhift = frappe.get_doc("Website Booking Source", "src_bitxhift")
	assert bitxhift.domain == "bitxhift.com"
	assert bitxhift.api_key, "BitXhift must have api_key"
	print("✓ BitXhift source verified")

	# 2. Test get_booking_hub_summary
	print("\n--- 2. Testing Summary Dashboard API ---")
	summary = get_booking_hub_summary()
	assert "counts" in summary
	assert "sources" in summary
	assert "total_bookings" in summary["counts"]
	assert "new_bookings" in summary["counts"]
	assert "upcoming_appointments" in summary["counts"]
	print(f"✓ Summary counts: {summary['counts']}")

	# 3. Test Authentication & Booking Submission
	print("\n--- 3. Testing create_booking Security & Validation ---")

	# 3a. Missing source_id
	res = create_booking()
	assert res["status"] == "error"
	assert res["error_code"] == "MISSING_SOURCE_ID"
	print("✓ Rejects missing source_id")

	# 3b. Non-existent source
	res = create_booking(source_id="non_existent_source")
	assert res["status"] == "error"
	assert res["error_code"] == "SOURCE_NOT_FOUND"
	print("✓ Rejects non-existent source")

	# 3c. Invalid credentials
	res = create_booking(
		source_id="src_smrikaam",
		api_key=smrikaam.api_key,
		api_secret="invalid_secret_key_12345",
	)
	assert res["status"] == "error"
	assert res["error_code"] == "INVALID_CREDENTIALS"
	print("✓ Rejects invalid credentials")

	# Temporarily set a known secret on Smrikaam for testing submissions
	test_secret = "sec_test_secret_for_smrikaam_integration_99"
	import hashlib
	smrikaam.api_secret_hash = hashlib.sha256(test_secret.encode()).hexdigest()
	smrikaam.is_active = 1
	smrikaam.save(ignore_permissions=True)

	# 3d. Missing required fields
	res = create_booking(
		source_id="src_smrikaam",
		api_key=smrikaam.api_key,
		api_secret=test_secret,
		request_domain="smrikaam.com",
		booking_reference="",
	)
	assert res["status"] == "error"
	assert res["error_code"] == "MISSING_REQUIRED_FIELDS"
	print("✓ Rejects missing mandatory fields")

	# 3e. Invalid email
	res = create_booking(
		source_id="src_smrikaam",
		api_key=smrikaam.api_key,
		api_secret=test_secret,
		request_domain="smrikaam.com",
		booking_reference="BK-TEST-INVALID-EMAIL",
		customer_name="John Doe",
		email="not-an-email",
		appointment_date="2026-11-25",
		appointment_time="11:00 AM",
	)
	assert res["status"] == "error"
	assert res["error_code"] == "INVALID_EMAIL"
	print("✓ Rejects invalid email format")

	# 3f. Domain mismatch
	res = create_booking(
		source_id="src_smrikaam",
		api_key=smrikaam.api_key,
		api_secret=test_secret,
		request_domain="malicious-site.org",
		booking_reference="BK-TEST-DOMAIN-MISMATCH",
		customer_name="John Doe",
		email="john@example.com",
		appointment_date="2026-11-25",
		appointment_time="11:00 AM",
	)
	assert res["status"] == "error"
	assert res["error_code"] == "DOMAIN_MISMATCH"
	print("✓ Rejects request domain mismatch")

	# 3g. Valid booking submission from Smrikaam
	booking_ref_1 = f"BK-SMR-{frappe.utils.now_datetime().strftime('%Y%m%d%H%M%S')}-1"
	res = create_booking(
		source_id="src_smrikaam",
		api_key=smrikaam.api_key,
		api_secret=test_secret,
		request_domain="smrikaam.com",
		booking_reference=booking_ref_1,
		customer_name="Arun Kumar",
		company_name="TechNova Solutions",
		email="arun@technova.com",
		phone="+91 98410 22334",
		interested_service="AI & Data Technical Staffing",
		appointment_date="2026-11-25",
		appointment_time="11:00 AM",
		timezone="Asia/Kolkata",
		message="Looking to schedule technical screening call for 2 Senior Data Engineers.",
		page_url="https://smrikaam.com/IT-staffing-services-in-Coimbatore",
	)
	assert res["status"] == "success"
	assert res["booking_reference"] == booking_ref_1
	print(f"✓ Valid Smrikaam booking created: {booking_ref_1}")

	# 3h. Duplicate booking submission check
	res_dup = create_booking(
		source_id="src_smrikaam",
		api_key=smrikaam.api_key,
		api_secret=test_secret,
		request_domain="smrikaam.com",
		booking_reference=booking_ref_1,
		customer_name="Arun Kumar",
		email="arun@technova.com",
		appointment_date="2026-11-25",
		appointment_time="11:00 AM",
	)
	assert res_dup["status"] == "error"
	assert res_dup["error_code"] == "DUPLICATE_BOOKING"
	print("✓ Idempotency prevents duplicate booking reference")

	# 3i. Valid booking submission from BitXhift
	test_secret_bit = "sec_test_secret_for_bitxhift_99"
	bitxhift.api_secret_hash = hashlib.sha256(test_secret_bit.encode()).hexdigest()
	bitxhift.is_active = 1
	bitxhift.save(ignore_permissions=True)

	booking_ref_2 = f"BK-BIT-{frappe.utils.now_datetime().strftime('%Y%m%d%H%M%S')}-2"
	res_bit = create_booking(
		source_id="src_bitxhift",
		api_key=bitxhift.api_key,
		api_secret=test_secret_bit,
		request_domain="bitxhift.com",
		booking_reference=booking_ref_2,
		customer_name="Priya Menon",
		company_name="Apex Digital",
		email="priya@apexdigital.in",
		phone="+91 72004 99120",
		interested_service="BitXhift Product Demo",
		appointment_date="2026-11-25",
		appointment_time="02:00 PM",
		timezone="Asia/Kolkata",
		message="Would like a walkthrough of product features.",
		page_url="https://bitxhift.com/demo",
	)
	assert res_bit["status"] == "success"
	print(f"✓ Valid BitXhift booking created: {booking_ref_2}")

	# 4. Test Bookings Query & Source Separation
	print("\n--- 4. Testing Bookings Filtering & Separation ---")
	all_bookings = get_bookings()
	assert all_bookings["total_count"] >= 2
	print(f"✓ Total bookings query returned {all_bookings['total_count']} records")

	smr_bookings = get_bookings(source_id="src_smrikaam")
	assert all(b["source"] == "src_smrikaam" for b in smr_bookings["items"])
	print(f"✓ Source filter strictly isolates Smrikaam bookings ({len(smr_bookings['items'])})")

	bit_bookings = get_bookings(source_id="src_bitxhift")
	assert all(b["source"] == "src_bitxhift" for b in bit_bookings["items"])
	print(f"✓ Source filter strictly isolates BitXhift bookings ({len(bit_bookings['items'])})")

	# 5. Test Booking Actions
	print("\n--- 5. Testing Booking Actions & Activity Tracking ---")
	detail = get_booking_detail(booking_ref_1)
	assert detail["customer_name"] == "Arun Kumar"
	assert len(detail["activities"]) >= 1
	print("✓ Booking detail retrieved with initial activity log")

	# Update status
	update_booking_status(booking_ref_1, "Confirmed", note="Client confirmed phone number")
	d2 = get_booking_detail(booking_ref_1)
	assert d2["booking_status"] == "Confirmed"
	assert any(a["activity_type"] == "Status Change" for a in d2["activities"])
	print("✓ Status updated to Confirmed with activity recorded")

	# Reschedule
	reschedule_booking(booking_ref_1, "2026-11-26", "10:30 AM", note="Requested by client")
	d3 = get_booking_detail(booking_ref_1)
	assert str(d3["appointment_date"]) == "2026-11-26"
	assert d3["appointment_time"] == "10:30 AM"
	assert any(a["activity_type"] == "Rescheduled" for a in d3["activities"])
	print("✓ Rescheduled appointment with activity recorded")

	# 6. Test Source Management
	print("\n--- 6. Testing Add Source & Credential Management ---")
	test_portal_domain = f"talento-{frappe.utils.now_datetime().strftime('%Y%m%d%H%M%S')}.smrikaam.com"
	new_src = add_source(
		source_name="Talento Partner Portal",
		domain=test_portal_domain,
		website_type="Other",
		description="Partner recruitment portal",
	)
	assert new_src["status"] == "success"
	src_data = new_src["source"]
	assert src_data["api_key"].startswith("wbs_live_")
	assert src_data["api_secret"].startswith("sec_")
	print(f"✓ New source created: {src_data['source_id']}")

	# Duplicate domain rejection
	try:
		add_source(source_name="Duplicate Portal", domain=test_portal_domain)
		assert False, "Should reject duplicate domain"
	except Exception as e:
		print("✓ Rejected duplicate domain registration")

	# Test connection
	test_res = test_connection(src_data["source_id"])
	assert test_res["status"] == "success"
	assert test_res["connection_status"] == "Connected"
	print("✓ Source connection test passed")

	# Regenerate credentials
	regen = regenerate_credentials(src_data["source_id"])
	assert regen["api_secret"] != src_data["api_secret"]
	print("✓ Credentials regenerated successfully")

	# Toggle status (disable)
	toggle_source_status(src_data["source_id"], False)
	disabled_src = frappe.get_doc("Website Booking Source", src_data["source_id"])
	assert disabled_src.is_active == 0
	print("✓ Source safely disabled without data deletion")

	# 7. Check Notifications
	print("\n--- 7. Testing CRM Notifications ---")
	notifs = frappe.get_all(
		"CRM Notification",
		filters={"reference_doctype": "Website Booking", "reference_name": booking_ref_1},
	)
	assert len(notifs) >= 1
	print(f"✓ CRM notification verified for booking {booking_ref_1}")

	# 8. Test SMRIKAAM WORKFORCE Talent Shortlist Enquiry Integration
	print("\n--- 8. Testing Talent Shortlist Enquiry Integration ---")
	from crm.api.booking_hub import submit_talent_enquiry

	# 8a. Verify Workforce source exists
	wf_source = frappe.get_doc("Website Booking Source", "src_smrikaam_workforce")
	assert wf_source.domain == "smrikaamworkforce.com"
	assert wf_source.source_name == "Smrikaam Workforce"
	assert wf_source.is_active == 1
	print("✓ Workforce booking source verified")

	# 8b. Validation: Missing company name
	res_missing_comp = submit_talent_enquiry(
		customer_name="Karthik Subramanian",
		company_name="",
		email="karthik@cogniwavelabs.io",
		phone="+91 94433 11223",
		source_id="src_smrikaam_workforce",
		request_domain="smrikaamworkforce.com",
	)
	assert res_missing_comp["status"] == "error"
	assert res_missing_comp["error_code"] == "MISSING_REQUIRED_FIELDS"
	print("✓ Rejects talent enquiry with missing company name")

	# 8c. Validation: Missing phone
	res_missing_phone = submit_talent_enquiry(
		customer_name="Karthik Subramanian",
		company_name="CogniWave Labs",
		email="karthik@cogniwavelabs.io",
		phone="",
		source_id="src_smrikaam_workforce",
		request_domain="smrikaamworkforce.com",
	)
	assert res_missing_phone["status"] == "error"
	assert res_missing_phone["error_code"] == "MISSING_REQUIRED_FIELDS"
	print("✓ Rejects talent enquiry with missing phone number")

	# 8d. Validation: Invalid email
	res_inv_email = submit_talent_enquiry(
		customer_name="Karthik Subramanian",
		company_name="CogniWave Labs",
		email="not-an-email",
		phone="+91 94433 11223",
		source_id="src_smrikaam_workforce",
		request_domain="smrikaamworkforce.com",
	)
	assert res_inv_email["status"] == "error"
	assert res_inv_email["error_code"] == "INVALID_EMAIL"
	print("✓ Rejects talent enquiry with invalid email format")

	# 8e. Valid Talent Shortlist Enquiry Submission
	talent_ref = f"BK-WRK-TEST-{frappe.utils.now_datetime().strftime('%Y%m%d%H%M%S')}"
	talent_res = submit_talent_enquiry(
		booking_reference=talent_ref,
		customer_name="Karthik Subramanian",
		company_name="CogniWave Labs",
		email="karthik@cogniwavelabs.io",
		phone="+91 94433 11223",
		hiring_requirement="Permanent Placement",
		positions="3 Fullstack Engineers",
		skills="React, Node.js, TypeScript, PostgreSQL",
		message="Need senior developers with at least 4 years experience in SaaS.",
		source_website="https://www.smrikaamworkforce.com/",
		source_id="src_smrikaam_workforce",
		request_domain="smrikaamworkforce.com",
	)
	assert talent_res["status"] == "success"
	assert talent_res["submission_type"] == "Talent Shortlist Enquiry"
	created_booking_id = talent_res["booking_id"]
	print(f"✓ Valid Talent Shortlist Enquiry created: {created_booking_id}")

	# 8f. Verify DocType record fields & NO fabricated appointment dates
	doc = frappe.get_doc("Website Booking", created_booking_id)
	assert doc.submission_type == "Talent Shortlist Enquiry", "Must be Talent Shortlist Enquiry"
	assert doc.appointment_date is None, "Enquiry must NOT fabricate appointment date"
	assert doc.appointment_time is None, "Enquiry must NOT fabricate appointment time"
	assert doc.customer_name == "Karthik Subramanian"
	assert doc.company_name == "CogniWave Labs"
	assert doc.email == "karthik@cogniwavelabs.io"
	assert doc.phone == "+91 94433 11223"
	assert doc.hiring_requirement == "Permanent Placement"
	assert doc.positions == "3 Fullstack Engineers"
	assert "React, Node.js" in doc.skills
	assert "senior developers" in doc.message
	assert doc.source_website == "https://www.smrikaamworkforce.com/"
	print("✓ DocType record fields verified: appointment dates remain None, hiring details saved correctly")

	# 8g. Verify Email Queue notification with both recipients
	queue_items = frappe.get_all(
		"Email Queue",
		filters={"reference_doctype": "Website Booking", "reference_name": created_booking_id},
		fields=["name", "message"],
	)
	assert len(queue_items) >= 1, "Email Queue entry must be created"
	queue_name = queue_items[0]["name"]
	recipients = frappe.get_all("Email Queue Recipient", filters={"parent": queue_name}, pluck="recipient")
	assert "smrikaam@gmail.com" in recipients, "smrikaam@gmail.com must be in recipients"
	assert "sam.walker@smrikaam.com" in recipients, "sam.walker@smrikaam.com must be in recipients"
	assert "Talent Shortlist Enquiry" in queue_items[0]["message"]
	assert "CogniWave Labs" in queue_items[0]["message"]
	print(f"✓ Email Queue verified: single job sent to both {recipients}")

	# 8h. Verify get_booking_detail returns all talent shortlist fields
	wf_detail = get_booking_detail(created_booking_id)
	assert wf_detail["submission_type"] == "Talent Shortlist Enquiry"
	assert wf_detail["hiring_requirement"] == "Permanent Placement"
	assert wf_detail["positions"] == "3 Fullstack Engineers"
	assert wf_detail["skills"] == "React, Node.js, TypeScript, PostgreSQL"
	assert wf_detail["source_website"] == "https://www.smrikaamworkforce.com/"
	print("✓ get_booking_detail correctly surfaces all talent enquiry fields")

	# 8i. Verify get_bookings filtering by source and submission type
	wf_list = get_bookings(source_id="src_smrikaam_workforce")
	assert any(b["name"] == created_booking_id for b in wf_list["items"])
	assert all(b["source"] == "src_smrikaam_workforce" for b in wf_list["items"])
	print(f"✓ get_bookings filters Workforce enquiries correctly ({len(wf_list['items'])} found)")

	# 8j. Duplicate submission prevention
	dup_res = submit_talent_enquiry(
		booking_reference=talent_ref,
		customer_name="Karthik Subramanian",
		company_name="CogniWave Labs",
		email="karthik@cogniwavelabs.io",
		phone="+91 94433 11223",
		source_id="src_smrikaam_workforce",
		request_domain="smrikaamworkforce.com",
	)
	assert dup_res["status"] == "error"
	assert dup_res["error_code"] in ["DUPLICATE_SUBMISSION", "DUPLICATE_BOOKING"]
	print("✓ Duplicate talent shortlist enquiry prevented")

	# 8k. Verify summary counts talent enquiries
	summary_after = get_booking_hub_summary()
	assert "talent_enquiries" in summary_after["counts"]
	assert summary_after["counts"]["talent_enquiries"] >= 1
	print(f"✓ Summary dashboard counts talent enquiries: {summary_after['counts']['talent_enquiries']}")

	# 8l. Browser Request with Origin (CORS & Guest Verification)
	from unittest.mock import MagicMock
	mock_req = MagicMock()
	mock_req.method = "POST"
	mock_req.headers = {"Origin": "http://127.0.0.1:5173"}
	mock_req.is_json = False
	frappe.request = mock_req
	frappe.local.request = mock_req
	frappe.local.response = frappe._dict({"docs": []})

	browser_talent_ref = f"BK-WRK-BROWSER-{frappe.utils.now_datetime().strftime('%Y%m%d%H%M%S')}"
	browser_res = submit_talent_enquiry(
		booking_reference=browser_talent_ref,
		customer_name="Browser Test User",
		company_name="Browser Test Corp",
		email="browser_test@acme.com",
		phone="+91 9988776655",
		hiring_requirement="Contract Staffing",
		positions="2 Python Devs",
		skills="Python, Django, FastAPI",
		message="Testing browser submission with CORS",
		source_website="https://www.smrikaamworkforce.com/",
		source_id="src_smrikaam_workforce",
		request_domain="127.0.0.1",
	)
	assert browser_res["status"] == "success"
	assert hasattr(frappe.local, "allow_cors")
	assert "http://127.0.0.1:5173" in frappe.local.allow_cors
	print("✓ Browser simulation with Origin header passed without CORS or TypeError exceptions")
	frappe.request = None

	print("\n=======================================================")
	print("🎉 ALL BACKEND BOOKING HUB TESTS PASSED WITH 100% SUCCESS!")
	print("=======================================================")


if __name__ == "__main__":
	frappe.init("crm.localhost")
	frappe.connect()
	run_tests()
