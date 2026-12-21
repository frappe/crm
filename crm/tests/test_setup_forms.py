from unittest.mock import patch

import frappe
from bs4 import BeautifulSoup
from frappe.tests import IntegrationTestCase

from crm.api.setup import form_reader, forms
from crm.domain_enrichment.result import CrawledPage
from crm.tests.test_record_api import AgentApiRules

URL = "https://fashionrazor.com/contact"

# a WordPress contact page: a search box, a newsletter signup and a Contact Form 7 form
WORDPRESS_PAGE = """
<html><head><title>Contact | Fashion Razor</title></head><body>
<form role="search" action="/"><input type="search" name="s"><button>Search</button></form>
<h1>Talk to our studio</h1>
<form class="wpcf7-form" action="/contact/#wpcf7">
  <input type="hidden" name="_wpcf7" value="12">
  <div class="row">
    <div class="col-md-6"><label for="f-name">Your name *</label><input id="f-name" name="your-name"></div>
    <div class="col-md-6"><label for="f-mail">Email</label><input id="f-mail" type="email" name="your-email" required></div>
  </div>
  <label>Company <input name="company-name"></label>
  <input type="tel" name="contact-phone" placeholder="Phone number">
  <select name="budget"><option value="">Pick one</option><option value="s">Under $5k</option><option value="m">$5k to $20k</option></select>
  <textarea name="your-message" aria-label="How can we help?"></textarea>
  <div style="display:none"><input name="website-url-check"></div>
  <input name="hp_trap" tabindex="-1">
  <textarea name="g-recaptcha-response"></textarea>
  <label><input type="checkbox" name="agree"> I agree to the privacy policy</label>
  <input type="submit" value="Send">
</form>
<footer><form action="/subscribe"><input type="email" name="EMAIL" placeholder="Your email"></form></footer>
</body></html>
"""

# a form split into sections by fieldsets and headings, with a radio group
SECTIONED_PAGE = """
<html><body><h2>Start a project</h2>
<form>
  <fieldset><legend>About you</legend>
    <input name="first_name" autocomplete="given-name" placeholder="First name">
    <input name="last_name" autocomplete="family-name" placeholder="Last name">
  </fieldset>
  <h3>Your project</h3>
  <div class="gfield gfield--width-half"><label for="d">Start date</label><input id="d" type="date" name="input_7"></div>
  <div class="gfield gfield--width-half"><label for="b">Budget</label><input id="b" type="number" name="input_8"></div>
  <div class="gfield"><label for="m">Details</label><textarea id="m" name="input_9"></textarea></div>
  <fieldset><legend>How did you hear about us?</legend>
    <label><input type="radio" name="source" value="search"> Search</label>
    <label><input type="radio" name="source" value="friend"> A friend</label>
  </fieldset>
  <input type="password" name="never" style="display:none">
</form></body></html>
"""

HUBSPOT_PAGE = """
<html><body><h1>Contact</h1>
<form action="/subscribe"><input type="email" name="email"></form>
<script charset="utf-8" src="//js.hsforms.net/forms/embed/v2.js"></script>
<script>hbspt.forms.create({region: "na1", portalId: "1", formId: "x"});</script>
</body></html>
"""

LOGIN_PAGE = """
<html><body><form><input name="user"><input type="password" name="pass"></form></body></html>
"""


def read(html):
	return form_reader.read_page(BeautifulSoup(html, "html.parser"), URL, html)


class TestFormReader(IntegrationTestCase):
	def test_picks_the_contact_form_past_search_and_signup(self):
		result = read(WORDPRESS_PAGE)
		self.assertEqual(result["reason"], "")
		self.assertEqual(result["title"], "Talk to our studio")
		self.assertEqual(
			[field["label"] for field in result["fields"]],
			["Your name", "Email", "Company", "Phone number", "Budget", "How can we help?"],
		)

	def test_drops_hidden_honeypot_captcha_and_consent_fields(self):
		labels = [field["label"].lower() for field in read(WORDPRESS_PAGE)["fields"]]
		for dropped in (
			"website url check",
			"hp trap",
			"g recaptcha response",
			"i agree to the privacy policy",
		):
			self.assertNotIn(dropped, labels)

	def test_reads_types_required_and_options(self):
		fields = {field["label"]: field for field in read(WORDPRESS_PAGE)["fields"]}
		self.assertTrue(fields["Your name"]["required"])
		self.assertTrue(fields["Email"]["required"])
		self.assertFalse(fields["Company"]["required"])
		self.assertEqual(fields["Email"]["type"], "email")
		self.assertEqual(fields["Phone number"]["type"], "phone")
		self.assertEqual(fields["How can we help?"]["type"], "long")
		self.assertEqual(fields["Budget"]["type"], "select")
		self.assertEqual(fields["Budget"]["options"], ["Under $5k", "$5k to $20k"])

	def test_matches_lead_fields_and_keeps_the_visitors_labels(self):
		fields = {field["label"]: field["lead_field"] for field in read(WORDPRESS_PAGE)["fields"]}
		self.assertEqual(
			fields,
			{
				"Your name": "first_name",
				"Email": "email",
				"Company": "organization",
				"Phone number": "phone",
				"Budget": "",
				"How can we help?": "",
			},
		)

	def test_guesses_two_columns_from_half_width_fields(self):
		result = read(WORDPRESS_PAGE)
		self.assertEqual(result["sections"], [{"label": "", "columns": 2}, {"label": "", "columns": 1}])
		placed = [(field["section"], field["column"]) for field in result["fields"]]
		self.assertEqual(placed, [(0, 1), (0, 2), (1, 1), (1, 1), (1, 1), (1, 1)])

	def test_reads_sections_from_legends_and_headings(self):
		result = read(SECTIONED_PAGE)
		self.assertEqual(result["title"], "Start a project")
		self.assertEqual(
			result["sections"],
			[
				{"label": "About you", "columns": 1},
				{"label": "Your project", "columns": 2},
				{"label": "", "columns": 1},
				{"label": "How did you hear about us?", "columns": 1},
			],
		)
		fields = {field["label"]: field for field in result["fields"]}
		self.assertEqual(fields["First name"]["lead_field"], "first_name")
		self.assertEqual(fields["Last name"]["lead_field"], "last_name")
		self.assertEqual(fields["Start date"]["type"], "date")
		self.assertEqual(fields["Budget"]["type"], "number")
		self.assertEqual(fields["How did you hear about us?"]["options"], ["Search", "A friend"])
		self.assertNotIn("name", fields["Details"])

	def test_names_the_form_tool_of_a_script_drawn_form(self):
		result = read(HUBSPOT_PAGE)
		self.assertEqual((result["reason"], result["provider"]), ("script_form", "HubSpot"))
		self.assertEqual(result["fields"], [])

	def test_reports_no_form_for_a_login_form(self):
		result = read(LOGIN_PAGE)
		self.assertEqual((result["reason"], result["provider"]), ("no_form", ""))

	def test_names_google_forms_in_an_iframe(self):
		html = '<html><body><iframe src="https://docs.google.com/forms/d/e/1/viewform?embedded=true"></iframe></body></html>'
		self.assertEqual(read(html)["provider"], "Google Forms")

	def test_keeps_at_most_40_fields(self):
		inputs = "".join(f'<input name="extra_{index}" placeholder="Extra {index}">' for index in range(45))
		result = read(f"<form>{inputs}</form>")
		self.assertEqual(len(result["fields"]), 40)
		self.assertEqual(result["more_fields"], 5)

	def test_one_lead_field_takes_one_copied_field(self):
		result = read('<form><input type="email" name="email"><input type="email" name="email2"></form>')
		self.assertEqual([field["lead_field"] for field in result["fields"]], ["email", ""])

	def test_fetches_one_page_and_reports_an_unreachable_one(self):
		page = CrawledPage(url=URL, status_code=0, html="", error="timeout after 5s")
		with patch.object(form_reader, "crawl_page", return_value=(page, None)) as crawl:
			result = form_reader.read_form("fashionrazor.com/contact")
		self.assertEqual(crawl.call_args.args[0], URL)
		settings = crawl.call_args.args[1].settings
		self.assertEqual((settings["max_pages"], settings["request_timeout"]), (1, 5))
		self.assertEqual(result["reason"], "unreachable")

	def test_reports_a_refused_page_as_unreachable(self):
		page = CrawledPage(url=URL, status_code=403, html="<form><input><input></form>")
		soup = BeautifulSoup(page.html, "html.parser")
		with patch.object(form_reader, "crawl_page", return_value=(page, soup)):
			self.assertEqual(form_reader.read_form(URL)["reason"], "unreachable")

	def test_refuses_an_address_that_is_not_a_web_page(self):
		for url in ("", "ftp://example.com", "contact"):
			with self.assertRaises(frappe.ValidationError, msg=url):
				form_reader.read_form(url)


class TestSetupFormsApiRules(AgentApiRules, IntegrationTestCase):
	api_module = forms
	methods = frozenset({"read_form"})


class TestReadFormAccess(IntegrationTestCase):
	def test_needs_system_manager(self):
		from crm.tests.test_home import make_user

		user = make_user("setup.forms.sales@example.com", "Sales User")
		frappe.set_user(user)
		try:
			with self.assertRaises(frappe.PermissionError):
				forms.read_form(URL)
		finally:
			frappe.set_user("Administrator")


class TestReadFormPath(IntegrationTestCase):
	def test_answers_at_the_package_path(self):
		self.assertIn(frappe.get_attr("crm.api.setup.read_form"), frappe.whitelisted)
