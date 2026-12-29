# Copyright (c) 2025, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import re

import frappe
import requests
from frappe import _
from frappe.model.document import Document

# The API key and token go to this host, e.g. api.exotel.com or api.in.exotel.com
EXOTEL_HOST = re.compile(r"([a-z0-9-]+\.)+exotel\.(com|in)", re.ASCII | re.IGNORECASE)


def validate_exotel_host(host: str | None):
	if not EXOTEL_HOST.fullmatch(host or ""):
		frappe.throw(_("Subdomain must be an Exotel address, such as api.exotel.com"))


class CRMExotelSettings(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		account_sid: DF.Data | None
		api_key: DF.Data | None
		api_token: DF.Password | None
		enabled: DF.Check
		record_call: DF.Check
		subdomain: DF.Data | None
		webhook_verify_token: DF.Password | None
	# end: auto-generated types

	def validate(self):
		self.validate_subdomain()
		self.verify_credentials()

	def validate_subdomain(self):
		if self.subdomain:
			validate_exotel_host(self.subdomain)

	def verify_credentials(self):
		if self.enabled:
			validate_exotel_host(self.subdomain)
			try:
				response = requests.get(
					"https://{subdomain}/v1/Accounts/{sid}".format(
						subdomain=self.subdomain, sid=self.account_sid
					),
					auth=(self.api_key, self.get_password("api_token")),
					timeout=30,
				)
			except requests.RequestException:
				# not logged: the Error Log also keeps the form, with a new token in it
				frappe.throw(_("Could not reach Exotel. Try again."))
			if response.status_code != 200:
				frappe.throw(
					_("Please enter valid exotel Account SID, API key & API token: {0}").format(
						response.reason
					),
					title=_("Invalid credentials"),
				)
