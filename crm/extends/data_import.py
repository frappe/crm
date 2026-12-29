import frappe
from frappe import _
from frappe.core.doctype.file.utils import find_file_by_url


class CRMDataImport:
	"""An import reads only files its user can open. Sales Users can import, and Frappe's importer
	opens any File by its URL."""

	def get_importer(self):
		self.check_file_access()
		return super().get_importer()

	def check_file_access(self):
		# the importer reads the first of these that is set
		source = self.google_sheets_url or self.import_file
		if not source or find_file_by_url(source):
			return
		if "docs.google.com/spreadsheets" in source and not frappe.db.exists("File", {"file_url": source}):
			return
		frappe.throw(_("You can't open this file, or it doesn't exist"), frappe.PermissionError)
