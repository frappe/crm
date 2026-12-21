import frappe
import frappe.client
from frappe.tests import IntegrationTestCase

from crm.api.setup import draft, status
from crm.api.setup.draft import get_setup_draft, save_setup_draft
from crm.tests.test_home import make_user
from crm.tests.test_record_api import AgentApiRules

SALES_MANAGER = "setup.draft.manager@example.com"
SALES_USER = "setup.draft.user@example.com"
EMPTY = {"version": 1, "description": "", "files": [], "follow_ups": [], "parts": {}}
PARTS = {
	"brand": {"values": {"brand_name": "Meridian Pumps", "brand_logo": ""}, "guesses": [], "edited": False},
	"lead_channels": {"values": {"channels": ["email", "form"]}, "guesses": [], "edited": False},
	"lead_sources": {"values": {"sources": ["Email", "IndiaMART", "Dealer"]}, "guesses": [], "edited": False},
	"website_form": {
		"values": {"title": "Request a quote", "fields": ["Name", "Email", "Phone"]},
		"guesses": ["title"],
		"edited": False,
	},
	"deal_stages": {
		"values": {"stages": [{"label": "Enquiry", "color": "gray"}, {"label": "Site visit"}]},
		"guesses": [],
		"edited": True,
	},
	"currency": {"values": {"currency": "INR"}, "guesses": ["currency"], "edited": False},
	"team_invites": {
		"values": {"invites": [{"email": "arjun@example.com", "role": "Sales User"}]},
		"guesses": [],
		"edited": False,
	},
	"lead_owners": {
		"values": {"rule": "Round Robin", "users": ["arjun@example.com"]},
		"guesses": ["rule"],
		"edited": False,
	},
}
FOLLOW_UP = {
	"question": "Which orders need a credit check?",
	"choices": ["Every order"],
	"answer": "Every order",
}


def stored_draft():
	return frappe.db.get_single_value("FCRM Settings", "setup_draft")


class TestSetupDraftApiRules(AgentApiRules, IntegrationTestCase):
	api_module = draft
	methods = frozenset({"get_setup_draft", "save_setup_draft"})
	reads = frozenset({"get_setup_draft"})


class TestSetupDraft(IntegrationTestCase):
	def setUp(self):
		frappe.db.set_single_value("FCRM Settings", {"setup_completed": 0, "setup_draft": None})

	def tearDown(self):
		frappe.set_user("Administrator")

	def test_no_draft_reads_as_an_empty_one(self):
		self.assertEqual(get_setup_draft(), EMPTY)

	def test_saved_draft_reads_back_whole(self):
		saved = save_setup_draft(" We sell pumps. ", follow_ups=[FOLLOW_UP], parts=PARTS)
		self.assertEqual(saved["description"], "We sell pumps.")
		self.assertEqual(saved["follow_ups"], [{**FOLLOW_UP, "skipped": False}])
		self.assertEqual(saved["parts"], PARTS)
		self.assertEqual(get_setup_draft(), saved)

	def test_a_save_changes_only_what_it_gives(self):
		save_setup_draft("We sell pumps.", parts=PARTS)
		lead_sources = {"values": {"sources": ["Trade show"]}, "guesses": [], "edited": True}
		saved = save_setup_draft(parts={"lead_sources": lead_sources, "currency": None})
		self.assertEqual(saved["description"], "We sell pumps.")
		self.assertEqual(saved["parts"]["lead_sources"], lead_sources)
		self.assertNotIn("currency", saved["parts"])
		self.assertEqual(saved["parts"]["brand"], PARTS["brand"])

	def test_a_skipped_follow_up_keeps_no_answer(self):
		skipped = {"question": "Who handles dealers?", "skipped": True}
		self.assertEqual(save_setup_draft(follow_ups=[skipped])["follow_ups"][0]["answer"], "")
		self.assertRaises(
			frappe.ValidationError, save_setup_draft, follow_ups=[{**skipped, "answer": "Priya"}]
		)

	def test_files_must_be_files_of_the_site(self):
		file = frappe.get_doc(doctype="File", file_name="price-list.txt", content="Pumps", is_private=1)
		file.insert()
		self.assertEqual(save_setup_draft(files=[file.file_url])["files"], [file.file_url])
		self.assertRaises(frappe.ValidationError, save_setup_draft, files=["/files/missing.pdf"])

	def test_a_stored_value_whose_record_is_gone_does_not_block_saving(self):
		file = frappe.get_doc(doctype="File", file_name="price-list.txt", content="Pumps", is_private=1)
		file.insert()
		save_setup_draft(files=[file.file_url])
		file.delete()
		self.assertEqual(save_setup_draft("We sell pumps.")["files"], [file.file_url])

	def test_bad_input_fails_loudly_and_saves_nothing(self):
		save_setup_draft("We sell pumps.")
		before = stored_draft()
		values = {"guesses": [], "edited": False}
		bad = [
			{"parts": {"quotes": {"values": {}, **values}}},
			{"parts": {"brand": {"values": {"brand_title": "Acme"}, **values}}},
			{"parts": {"brand": {"values": {"brand_name": "Acme"}, "guesses": ["favicon"], "edited": False}}},
			{"parts": {"brand": {"values": {"brand_name": "Acme"}, "guesses": [], "edited": "yes"}}},
			{"parts": {"currency": {"values": {"currency": "XYZ"}, **values}}},
			{"parts": {"team_invites": {"values": {"invites": [{"email": "arjun"}]}, **values}}},
			{"parts": {"team_invites": {"values": {"invites": [{"email": "x, a@example.com"}]}, **values}}},
			{"parts": {"brand": {"values": {"brand_logo": "javascript:alert(1)"}, **values}}},
			{"parts": {"lead_owners": {"values": {"rule": "Turns"}, **values}}},
			{"parts": {"lead_sources": {"values": {"sources": ["Email"] * 51}, **values}}},
			{"follow_ups": [FOLLOW_UP] * 4},
			{"description": "x" * 10001},
		]
		for changes in bad:
			with self.subTest(changes=list(changes)):
				self.assertRaises(frappe.ValidationError, save_setup_draft, **changes)
				self.assertEqual(stored_draft(), before)

	def test_a_stored_draft_that_no_longer_fits_starts_again_empty(self):
		frappe.db.set_single_value("FCRM Settings", "setup_draft", frappe.as_json({"version": 2}))
		self.assertEqual(get_setup_draft(), EMPTY)
		self.assertEqual(save_setup_draft("We sell pumps.")["description"], "We sell pumps.")

	def test_saving_writes_no_other_record(self):
		brand_name = frappe.db.get_single_value("FCRM Settings", "brand_name")
		counts = {
			doctype: frappe.db.count(doctype)
			for doctype in ("CRM Lead Source", "CRM Deal Status", "CRM Invitation", "Web Form")
		}
		save_setup_draft("We sell pumps.", parts=PARTS)
		self.assertEqual(frappe.db.get_single_value("FCRM Settings", "brand_name"), brand_name)
		self.assertEqual({doctype: frappe.db.count(doctype) for doctype in counts}, counts)

	def test_only_a_system_manager_reads_or_saves(self):
		frappe.set_user(make_user(SALES_MANAGER, "Sales Manager"))
		self.assertRaises(frappe.PermissionError, get_setup_draft)
		self.assertRaises(frappe.PermissionError, save_setup_draft, "We sell pumps.")

	def test_the_settings_document_hides_the_draft_from_crm_roles(self):
		save_setup_draft("We sell pumps.")
		sales_user, sales_manager = (
			make_user(SALES_USER, "Sales User"),
			make_user(SALES_MANAGER, "Sales Manager"),
		)
		frappe.set_user(sales_user)
		self.assertNotIn("setup_draft", frappe.client.get("FCRM Settings", "FCRM Settings"))
		frappe.set_user(sales_manager)
		frappe.client.set_value("FCRM Settings", "FCRM Settings", "setup_draft", "{}")
		frappe.set_user("Administrator")
		self.assertEqual(get_setup_draft()["description"], "We sell pumps.")

	def test_completing_setup_clears_the_draft_and_ends_saving(self):
		save_setup_draft("We sell pumps.", parts=PARTS)
		status.complete_setup()
		self.assertIsNone(stored_draft())
		self.assertEqual(get_setup_draft(), EMPTY)
		self.assertRaises(frappe.ValidationError, save_setup_draft, "We sell pumps.")

	def test_guided_setup_finishing_clears_the_draft(self):
		# guided Setup (pages/Setup.vue) finishes by saving the settings document
		save_setup_draft("We sell pumps.")
		frappe.client.set_value("FCRM Settings", "FCRM Settings", "setup_completed", 1)
		self.assertIsNone(stored_draft())
