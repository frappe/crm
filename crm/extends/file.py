import frappe

# the records whose readers may open the files of the record's emails
EMAIL_RECORD_DOCTYPES = ("CRM Lead", "CRM Deal")


class CRMFile:
	"""Whoever can read a lead or deal can open the files of its emails.

	Frappe opens a file on an email only for the email's owner and roles with plain read on
	Communication, so a received email's files stay closed to the record's other readers.
	"""

	def is_downloadable(self):
		return super().is_downloadable() or (
			self.attached_to_doctype == "Communication" and can_read_email_record(self.attached_to_name)
		)

	def validate_private_file_access(self):
		# a new File on the same bytes, such as the copy Forward attaches
		if not (self.file_url and has_readable_email_file(self.file_url)):
			super().validate_private_file_access()


def has_readable_email_file(file_url: str) -> bool:
	"""True if a private File with this URL is on an email of a lead or deal the user can read."""
	files = frappe.get_all(
		"File",
		filters={"file_url": file_url, "is_private": 1, "attached_to_doctype": "Communication"},
		fields=["file_url", "attached_to_name"],
	)
	# the database collation ignores case, the filesystem may not
	return any(file.file_url == file_url and can_read_email_record(file.attached_to_name) for file in files)


def can_read_email_record(communication: str | None) -> bool:
	"""True if the email is on a lead or deal the user can read, by CRM's rules and hierarchy,
	or is on no record and came in on one of the user's email accounts (Unmatched)."""
	if not communication:
		return False
	email = frappe.db.get_value(
		"Communication",
		communication,
		["reference_doctype", "reference_name", "email_account", "sent_or_received"],
		as_dict=True,
	)
	if not email:
		return False
	if not email.reference_doctype and not email.reference_name:
		return is_unmatched_email_reader(email)
	if email.reference_doctype not in EMAIL_RECORD_DOCTYPES or not email.reference_name:
		return False
	try:
		return frappe.has_permission(email.reference_doctype, "read", doc=email.reference_name)
	except frappe.DoesNotExistError:
		frappe.clear_last_message()
		return False


def is_unmatched_email_reader(email) -> bool:
	if email.sent_or_received != "Received" or not email.email_account:
		return False
	filters = {"parent": frappe.session.user, "parenttype": "User", "email_account": email.email_account}
	return bool(frappe.db.exists("User Email", filters))
