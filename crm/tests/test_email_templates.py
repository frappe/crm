import frappe
from frappe.tests import IntegrationTestCase

from crm.api.activity import find_email_templates, render_email_template
from crm.api.activity.ui import get_user_signature

AGENT = "templates.agent@example.com"


def make_template(name, subject, body, doctype="CRM Lead", enabled=1):
	frappe.delete_doc_if_exists("Email Template", name)
	return frappe.get_doc(
		{
			"doctype": "Email Template",
			"name": name,
			"subject": subject,
			"response": body,
			"reference_doctype": doctype,
			"enabled": enabled,
		}
	).insert(ignore_permissions=True)


class TestFindTemplates(IntegrationTestCase):
	def setUp(self):
		frappe.db.delete("Email Template")
		if not frappe.db.exists("User", AGENT):
			frappe.get_doc(
				{"doctype": "User", "email": AGENT, "first_name": "Agent", "send_welcome_email": 0}
			).insert(ignore_permissions=True)
		frappe.get_doc("User", AGENT).add_roles("Sales User")
		frappe.set_user(AGENT)

	def tearDown(self):
		frappe.set_user("Administrator")

	def names(self, found):
		return [row["name"] for row in found]

	def test_finds_a_keyword_that_only_the_body_has(self):
		make_template("Checking in", "Quick question", "Shall we book a demo next week?")
		found = find_email_templates("CRM Lead", ["demo"])
		self.assertEqual(self.names(found), ["Checking in"])
		self.assertEqual(set(found[0]), {"name", "subject", "preview"})

	def test_leaves_out_disabled_and_other_doctype_templates(self):
		make_template("Demo off", "Demo", "demo", enabled=0)
		make_template("Demo deal", "Demo", "demo", doctype="CRM Deal")
		make_template("Demo any", "Demo", "demo", doctype=None)
		self.assertEqual(self.names(find_email_templates("CRM Lead", ["demo"])), ["Demo any"])

	def test_no_match_finds_nothing(self):
		make_template("Pricing", "Our prices", "Here is the price list.")
		self.assertEqual(find_email_templates("CRM Lead", ["demo", "meeting"]), [])

	def test_a_name_or_subject_match_ranks_above_a_body_match(self):
		make_template("Welcome", "Hello", "We can do a demo any time.")
		make_template("Demo invite", "Book your demo", "Pick a slot.")
		self.assertEqual(self.names(find_email_templates("CRM Lead", ["demo"])), ["Demo invite", "Welcome"])

	def test_preview_is_plain_text(self):
		make_template("Html", "Demo", "<p>Book a <b>demo</b></p>")
		self.assertEqual(find_email_templates("CRM Lead", ["demo"])[0]["preview"], "Book a demo")

	def test_non_sales_users_are_refused(self):
		frappe.set_user("Administrator")
		outsider = "templates.outsider@example.com"
		if not frappe.db.exists("User", outsider):
			frappe.get_doc(
				{"doctype": "User", "email": outsider, "first_name": "Out", "send_welcome_email": 0}
			).insert(ignore_permissions=True)
		frappe.set_user(outsider)
		with self.assertRaises(frappe.PermissionError):
			find_email_templates("CRM Lead", ["demo"])


class TestRenderTemplate(IntegrationTestCase):
	def test_fills_the_template_from_the_record_as_the_composer_does(self):
		make_template("Hi", "Hi {{ first_name }}", "Hello {{ doc.first_name }}")
		lead = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Asha"}).insert(ignore_permissions=True)
		rendered = render_email_template("Hi", "CRM Lead", lead.name)
		self.assertEqual(rendered["subject"], "Hi Asha")
		self.assertIn("Hello Asha", rendered["message"])


class TestReadOnlyEmailApis(IntegrationTestCase):
	def test_flow_runs_them_without_approval(self):
		for method in (find_email_templates, render_email_template, get_user_signature):
			with self.subTest(method=method.__name__):
				self.assertIn(method, frappe.whitelisted)
				self.assertTrue(getattr(method, "read_only", False))
