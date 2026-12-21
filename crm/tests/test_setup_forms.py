import io
import json
from unittest.mock import patch

import frappe
from bs4 import BeautifulSoup
from frappe.tests import IntegrationTestCase

from crm.api.setup import form_image, form_reader, forms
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

	def test_names_a_frappe_web_form(self):
		html = '<html><body><div class="web-form-container"></div><script>frappe.web_form = {}</script></body></html>'
		result = read(html)
		self.assertEqual((result["reason"], result["provider"]), ("script_form", "a Frappe Web Form"))

	def test_reports_a_form_framed_from_another_page(self):
		html = '<html><body><iframe src="/contact-us-form/new"></iframe></body></html>'
		self.assertEqual(read(html)["reason"], "framed_form")
		self.assertEqual(
			read('<html><body><iframe src="/video"></iframe></body></html>')["reason"], "no_form"
		)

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
	methods = frozenset({"discard_form_image", "read_form", "read_form_image"})


class TestReadFormAccess(IntegrationTestCase):
	def test_needs_system_manager(self):
		from crm.tests.test_home import make_user

		user = make_user("setup.forms.sales@example.com", "Sales User")
		frappe.set_user(user)
		try:
			with self.assertRaises(frappe.PermissionError):
				forms.read_form(URL)
			with self.assertRaises(frappe.PermissionError):
				forms.read_form_image("/private/files/form.png")
			with self.assertRaises(frappe.PermissionError):
				forms.discard_form_image("/private/files/form.png")
		finally:
			frappe.set_user("Administrator")


class TestReadFormPath(IntegrationTestCase):
	def test_answers_at_the_package_path(self):
		self.assertIn(frappe.get_attr("crm.api.setup.read_form"), frappe.whitelisted)
		self.assertIn(frappe.get_attr("crm.api.setup.read_form_image"), frappe.whitelisted)
		self.assertIn(frappe.get_attr("crm.api.setup.discard_form_image"), frappe.whitelisted)


SCREENSHOT_ANSWER = {
	"is_form": True,
	"title": "Contact us",
	"sections": [{"label": ""}],
	"fields": [
		{"label": "First Name", "type": "text", "required": True, "section": 0, "half": True, "column": 1},
		{"label": "Email", "type": "email", "required": True, "section": 0, "half": True, "column": 2},
		{"label": "Industry", "type": "select", "options": ["Retail", "Services"], "half": True},
		{"label": "Tell us more", "type": "long", "section": 0, "half": False},
		{"label": "I agree to the privacy policy", "type": "checkbox", "section": 0},
	],
}


class TestFormImageAnswer(IntegrationTestCase):
	def test_maps_the_models_json_to_read_forms_copy(self):
		result = form_image.parse_answer(json.dumps(SCREENSHOT_ANSWER))
		self.assertEqual((result["url"], result["title"], result["reason"]), ("", "Contact us", ""))
		self.assertEqual(result["sections"], [{"label": "", "columns": 2}, {"label": "", "columns": 1}])
		fields = {field["label"]: field for field in result["fields"]}
		self.assertEqual((fields["Tell us more"]["section"], fields["Tell us more"]["column"]), (1, 1))
		self.assertEqual(list(fields), ["First Name", "Email", "Industry", "Tell us more"])
		self.assertEqual(fields["First Name"]["lead_field"], "first_name")
		self.assertEqual(fields["Email"]["lead_field"], "email")
		self.assertEqual((fields["Email"]["column"], fields["Email"]["required"]), (2, True))
		self.assertEqual(fields["Industry"]["options"], ["Retail", "Services"])
		self.assertEqual(fields["Tell us more"]["type"], "long")
		self.assertEqual(set(fields["Email"]), set(read(WORDPRESS_PAGE)["fields"][0]))

	def test_a_full_width_field_between_two_column_runs_gets_its_own_section(self):
		half = {"type": "text", "half": True}
		answer = {
			"is_form": True,
			"sections": [{"label": "About you"}, {"label": "Your project"}],
			"fields": [
				{**half, "label": "First Name", "column": 1},
				{**half, "label": "Last Name", "column": 2},
				{**half, "label": "Country", "column": 1},
				{"label": "Message", "type": "long", "half": False},
				{**half, "label": "Budget", "column": 1},
				{**half, "label": "Deadline", "column": 2},
				{**half, "label": "Team size", "section": 1, "column": 1},
			],
		}
		result = form_image.parse_answer(json.dumps(answer))
		self.assertEqual(
			result["sections"],
			[
				{"label": "About you", "columns": 2},
				{"label": "", "columns": 1},
				{"label": "", "columns": 2},
				{"label": "Your project", "columns": 2},
			],
		)
		layout = [(field["label"], field["section"], field["column"]) for field in result["fields"]]
		self.assertEqual(
			layout,
			[
				("First Name", 0, 1),
				("Last Name", 0, 2),
				("Country", 0, 1),
				("Message", 1, 1),
				("Budget", 2, 1),
				("Deadline", 2, 2),
				("Team size", 3, 1),
			],
		)

	def test_untitled_sections_split_by_width_keep_their_own_fields(self):
		half = {"type": "text", "half": True}
		answer = {
			"is_form": True,
			"fields": [
				{**half, "label": "First Name", "column": 1},
				{**half, "label": "Last Name", "column": 2},
				{"label": "Message", "type": "long", "half": False},
				{**half, "label": "Start date", "column": 1},
				{**half, "label": "City", "column": 2},
			],
		}
		result = form_image.parse_answer(json.dumps(answer))
		self.assertEqual([section["columns"] for section in result["sections"]], [2, 1, 2])
		layout = [(field["label"], field["section"], field["column"]) for field in result["fields"]]
		self.assertEqual(layout[3:], [("Start date", 2, 1), ("City", 2, 2)])

	def test_reads_json_inside_a_fenced_reply(self):
		reply = "Here is the form:\n```json\n" + json.dumps(SCREENSHOT_ANSWER) + "\n```"
		self.assertEqual(len(form_image.parse_answer(reply)["fields"]), 4)

	def test_reports_a_screenshot_that_is_not_a_form(self):
		self.assertEqual(form_image.parse_answer('{"is_form": false}')["reason"], "not_a_form")
		empty = json.dumps({**SCREENSHOT_ANSWER, "fields": [{"label": ""}]})
		self.assertEqual(form_image.parse_answer(empty)["reason"], "not_a_form")

	def test_reports_a_reply_that_is_not_json(self):
		for reply in ("", "I see a form with a name box.", "{not json}", "[1, 2]"):
			self.assertEqual(form_image.parse_answer(reply)["reason"], "unreadable", msg=reply)

	def test_bounds_what_the_model_sends(self):
		answer = {
			"is_form": True,
			"sections": [{"label": f"Part {index}"} for index in range(12)],
			"fields": [
				{"label": "Size", "type": "slider", "section": 40, "column": 2, "options": list(range(30))},
				*({"label": f"Extra {index}", "type": "text", "section": index % 12} for index in range(45)),
			],
		}
		result = form_image.parse_answer(json.dumps(answer))
		self.assertEqual(len(result["sections"]), 10)
		self.assertEqual({section["columns"] for section in result["sections"]}, {1})
		self.assertEqual(result["fields"][-1]["section"], 9)
		size = result["fields"][0]
		self.assertEqual((size["type"], size["section"], size["column"]), ("text", 0, 1))
		self.assertEqual(len(size["options"]), 20)
		self.assertEqual((len(result["fields"]), result["more_fields"]), (40, 6))


class TestReadFormImage(IntegrationTestCase):
	def make_file(self, name="form.png", content=None):
		if content is None:
			from PIL import Image

			output = io.BytesIO()
			Image.new("RGB", (40, 20), "white").save(output, "PNG")
			content = output.getvalue()
		file = frappe.get_doc(
			{"doctype": "File", "file_name": name, "content": content, "is_private": 1}
		).insert(ignore_permissions=True)
		return file.file_url

	def read(self, file_url, answer=SCREENSHOT_ANSWER, ready=True):
		with (
			patch.object(form_image, "is_setup_agent_ready", return_value=ready),
			patch.object(form_image, "ask_model", return_value=json.dumps(answer)) as ask,
		):
			return form_image.read_form_image(file_url), ask

	def test_reads_the_image_once_and_deletes_its_file(self):
		file_url = self.make_file()
		result, ask = self.read(file_url)
		self.assertEqual(len(result["fields"]), 4)
		self.assertEqual(ask.call_count, 1)
		self.assertEqual(ask.call_args.args[1], "image/png")
		self.assertFalse(frappe.db.exists("File", {"file_url": file_url}))

	def test_reports_a_file_that_is_not_an_image(self):
		file_url = self.make_file("form.png", b"not an image")
		result, ask = self.read(file_url)
		self.assertEqual(result["reason"], "unreadable")
		ask.assert_not_called()
		self.assertFalse(frappe.db.exists("File", {"file_url": file_url}))

	def test_reports_a_missing_model_without_calling_one(self):
		result, ask = self.read(self.make_file(), ready=False)
		self.assertEqual(result["reason"], "no_model")
		ask.assert_not_called()

	def test_reports_a_failed_model_call(self):
		with (
			patch.object(form_image, "is_setup_agent_ready", return_value=True),
			patch.object(form_image, "ask_model", side_effect=TimeoutError),
			patch.object(frappe, "log_error"),
		):
			self.assertEqual(form_image.read_form_image(self.make_file())["reason"], "model_failed")

	def test_refuses_other_files_and_large_images(self):
		with self.assertRaises(frappe.ValidationError):
			form_image.read_form_image(self.make_file("form.txt", b"a form"))
		with patch.object(form_image, "IMAGE_MAX_BYTES", 10), self.assertRaises(frappe.ValidationError):
			form_image.read_form_image(self.make_file())
		with self.assertRaises(frappe.DoesNotExistError):
			form_image.read_form_image("/private/files/no-such-form.png")

	def test_refuses_a_bitmap_too_large_to_decode(self):
		with patch.object(form_image, "IMAGE_MAX_PIXELS", 100):
			result, ask = self.read(self.make_file())
		self.assertEqual(result["reason"], "unreadable")
		ask.assert_not_called()

	def test_keeps_a_file_a_document_holds_with_the_same_content(self):
		file_url = self.make_file()
		lead = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Ana"}).insert(ignore_permissions=True)
		kept = frappe.get_doc("File", {"file_url": file_url})
		kept.db_set({"attached_to_doctype": "CRM Lead", "attached_to_name": lead.name})
		fresh = self.make_file()
		self.assertEqual(fresh, file_url)

		self.read(fresh)
		self.assertTrue(frappe.db.exists("File", kept.name))
		self.assertFalse(
			frappe.db.exists("File", {"file_url": file_url, "attached_to_name": ("is", "not set")})
		)

	def test_discard_deletes_only_the_callers_fresh_upload(self):
		file_url = self.make_file()
		lead = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Ana"}).insert(ignore_permissions=True)
		kept = frappe.get_doc("File", {"file_url": file_url})
		kept.db_set({"attached_to_doctype": "CRM Lead", "attached_to_name": lead.name})
		fresh = self.make_file()

		forms.discard_form_image(fresh)
		self.assertTrue(frappe.db.exists("File", kept.name))
		self.assertFalse(
			frappe.db.exists("File", {"file_url": file_url, "attached_to_name": ("is", "not set")})
		)

	def test_discard_leaves_another_users_upload(self):
		file_url = self.make_file()
		other = frappe.get_doc(
			{
				"doctype": "User",
				"email": "setup.forms.other@example.com",
				"first_name": "Other",
				"send_welcome_email": 0,
				"roles": [{"role": "System Manager"}],
			}
		).insert(ignore_permissions=True)
		self.addCleanup(frappe.set_user, "Administrator")
		frappe.set_user(other.name)

		with self.assertRaises(frappe.DoesNotExistError):
			forms.discard_form_image(file_url)
		self.assertTrue(frappe.db.exists("File", {"file_url": file_url}))

	def test_shrinks_a_large_screenshot_for_the_model(self):
		from PIL import Image

		output = io.BytesIO()
		Image.new("RGB", (3000, 1500), "white").save(output, "PNG")
		file = frappe.get_doc("File", {"file_url": self.make_file(content=output.getvalue())})
		image, mime_type = form_image.get_image(file)
		self.assertEqual(mime_type, "image/jpeg")
		self.assertEqual(Image.open(io.BytesIO(image)).size, (2000, 1000))
