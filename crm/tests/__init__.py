import contextlib
import functools
import json
import os
import re
import unittest

import frappe


def before_tests():
	load_crm_user_test_records()


def load_crm_user_test_records():
	"""Load CRM user test records from crm/tests/test_records.json"""
	test_records_path = os.path.join(os.path.dirname(__file__), "test_records.json")

	if os.path.exists(test_records_path):
		with open(test_records_path) as f:
			test_records = json.load(f)

		for record in test_records:
			if not frappe.db.exists("User", record.get("email")):
				doc = frappe.get_doc(record)
				doc.insert(ignore_permissions=True, ignore_if_duplicate=True)


def make_default_outgoing_email_account(name, email_id):
	"""Add a default outgoing Email Account unless the site has one.

	Mark it default after the insert, by name. Inserting a default account updates every other
	Email Account row, and with snapshot isolation (MariaDB 11.8 default) that update fails with
	error 1020 when a background job commits to an Email Account row in the meantime."""
	if frappe.db.exists("Email Account", {"default_outgoing": 1}):
		return
	account = frappe.get_doc(
		{
			"doctype": "Email Account",
			"email_account_name": name,
			"email_id": email_id,
			"enable_outgoing": 1,
			"no_smtp_authentication": 1,
			"smtp_server": "localhost",
		}
	).insert(ignore_permissions=True)
	frappe.db.set_value("Email Account", account.name, "default_outgoing", 1)


OTHER_HOST = "elsewhere.invalid"


@contextlib.contextmanager
def request_from_other_host(scheme="http", headers=None):
	"""Run as a request whose Host header names another domain, on a site without host_name."""
	from frappe.utils import set_request

	conf = frappe.local.conf
	saved = conf.get("host_name"), conf.get("hostname"), getattr(frappe.local, "request", None)
	conf.host_name = conf.hostname = None
	set_request(method="POST", path="/", base_url=f"{scheme}://{OTHER_HOST}", headers=headers)
	try:
		yield
	finally:
		conf.host_name, conf.hostname, frappe.local.request = saved


def get_queued_email_html(recipient: str) -> str:
	"""The HTML part of the last email queued for `recipient`."""
	from email import message_from_string

	queue = frappe.get_all(
		"Email Queue Recipient",
		filters={"recipient": recipient},
		pluck="parent",
		order_by="creation desc",
		limit=1,
	)
	message = message_from_string(frappe.db.get_value("Email Queue", queue[0], "message"))
	html = next(part for part in message.walk() if part.get_content_type() == "text/html")
	return html.get_payload(decode=True).decode()


def get_linked_urls(html: str) -> list[str]:
	"""Every href and src in `html`."""
	return re.findall(r'(?:href|src)="([^"]+)"', html)


def requires_whatsapp(test):
	"""Skip a test case or a test on a site without the optional whatsapp app."""
	if isinstance(test, type):
		test.setUp = requires_whatsapp(test.setUp)
		return test

	@functools.wraps(test)
	def run_with_whatsapp(*args, **kwargs):
		if "whatsapp" not in frappe.get_installed_apps():
			raise unittest.SkipTest("WhatsApp is not installed")
		return test(*args, **kwargs)

	return run_with_whatsapp


@contextlib.contextmanager
def confirmed():
	"""The request carries the user's yes to a WhatsApp recipient change."""
	from crm.api.whatsapp import CONFIRM_PARAM

	frappe.form_dict[CONFIRM_PARAM] = 1
	try:
		yield
	finally:
		frappe.form_dict.pop(CONFIRM_PARAM, None)
