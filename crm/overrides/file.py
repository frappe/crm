import frappe
from frappe.core.doctype.file.file import File

# the records whose readers may open the files of the record's emails
EMAIL_RECORD_DOCTYPES = ("CRM Lead", "CRM Deal")


class CRMFile:
	"""Whoever can read a lead or deal can open the files of its emails.

	Frappe opens a file on an email only for the email's owner and roles with plain read on
	Communication, so a received email's files stay closed to the record's other readers.
	"""

	def is_downloadable(self) -> bool:
		"""Allow record readers to download email attachments under CRM permissions."""
		if self.attached_to_doctype != "Communication":
			return super().is_downloadable()
		try:
			return super().is_downloadable() or can_read_email_record(self.attached_to_name)
		except frappe.DoesNotExistError:
			frappe.clear_last_message()
			return False


def can_read_email_record(communication: str | None) -> bool:
	"""True if the email is on a lead or deal the user can read, by CRM's rules and hierarchy."""
	if not communication:
		return False
	email = frappe.db.get_value(
		"Communication",
		{"name": communication, "communication_medium": "Email"},
		["reference_doctype", "reference_name"],
		as_dict=True,
	)
	if not email or email.reference_doctype not in EMAIL_RECORD_DOCTYPES or not email.reference_name:
		return False
	return frappe.has_permission(email.reference_doctype, "read", doc=email.reference_name)


class CRMFileV15(CRMFile, File):
	"""Use the File controller directly on Frappe v15, which lacks mixin hooks."""
