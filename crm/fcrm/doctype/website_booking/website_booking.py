# Copyright (c) 2026, Smrikaam and contributors
# For license information, please see license.txt

import frappe
from frappe.model.document import Document


class WebsiteBooking(Document):
	def after_insert(self):
		self.update_source_counts()
		self.send_email_notification()

	def send_email_notification(self):
		try:
			from crm.api.booking_hub import send_booking_email_notification

			send_booking_email_notification(self)
		except Exception:
			frappe.log_error("Failed to trigger booking email notification in after_insert", "Booking Hub")

	def on_trash(self):
		self.update_source_counts()

	def update_source_counts(self):
		if not self.source:
			return
		total = frappe.db.count("Website Booking", {"source": self.source})
		new_count = frappe.db.count("Website Booking", {"source": self.source, "booking_status": "New"})
		frappe.db.set_value(
			"Website Booking Source",
			self.source,
			{
				"total_bookings": total,
				"new_bookings": new_count,
			},
			update_modified=False,
		)
