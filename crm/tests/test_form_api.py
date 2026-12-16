# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and Contributors
# See license.txt

from unittest.mock import patch

import frappe
<<<<<<< HEAD
=======
from frappe.tests import IntegrationTestCase
from frappe.website.doctype.web_form.web_form import get_form_data
>>>>>>> 49e320f (fix(forms): published forms accept Link fields only for records guests may select)

<<<<<<< HEAD
from crm.api import form as F
from crm.tests import CRMTestCase as FrappeTestCase
=======
from crm.api import form
from crm.api import settings as F
from crm.api.settings import ui as settings_ui
from crm.api.settings import web_forms
from crm.api.settings.web_forms import FIELD_TEXT_KEYS, FORM_TEXT_KEYS
<<<<<<< HEAD
from crm.patches.v1_0 import clean_saved_web_forms
>>>>>>> ddd5628 (fix: check web form conditions and text on save)
=======
from crm.patches.v1_0 import clean_saved_web_forms, remove_guest_hidden_links_from_published_forms
from crm.www import crm_form

FIRST_NAME = {"fieldname": "first_name", "fieldtype": "Data", "reqd": 1}
LINK_FORM = {
	"title": "L",
	"document_type": "CRM Lead",
	"fields": [FIRST_NAME, {"fieldname": "industry", "fieldtype": "Link"}],
}


def guest_form_fields(name):
	"""The fields Frappe's web form API serves a Guest for a published form."""
	frappe.set_user("Guest")
	try:
		data = get_form_data("CRM Lead", web_form_name=name)
	finally:
		frappe.set_user("Administrator")
	return [
		f.fieldname
		for f in data.web_form.web_form_fields
		if f.fieldtype not in ("Section Break", "Column Break")
	]
>>>>>>> 49e320f (fix(forms): published forms accept Link fields only for records guests may select)


def make_form(route, document_type="CRM Lead", **kw):
	"""Create a CRM form (native Web Form) and return its name."""
	payload = {"title": kw.pop("title", "Test Form"), "route": route, "document_type": document_type}
	payload.update(kw)
	return F.save_form(name=None, form=payload)["name"]


class TestFormAPI(FrappeTestCase):
	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.flags.in_web_form = False
		frappe.form_dict.pop("web_form", None)
		frappe.db.rollback()

	# ---- field picker ----

	def test_get_form_fields_returns_mappable_and_excludes_breaks(self):
		"""The picker returns collectible fields (first_name) and drops
		layout/no-value fields (Section Break) and unsupported types (Link)."""
		fields = F.get_form_fields("CRM Lead")
		names = {f["fieldname"] for f in fields}
		types = {f["fieldtype"] for f in fields}
		self.assertIn("first_name", names)
		self.assertNotIn("Section Break", types)
		self.assertNotIn("Column Break", types)
		# status is a Link — not collectible on a public form
		self.assertNotIn("status", names)

	def test_get_form_fields_rejects_unsupported_doctype(self):
		with self.assertRaises(frappe.ValidationError):
			F.get_form_fields("User")

	# ---- create / read config + seeding ----

	def test_new_lead_form_seeds_default_layout(self):
		"""A brand-new Lead form is seeded with a contact-capture layout and a
		hidden Status field with a default."""
		name = make_form("seed-lead")
		cfg = F.get_form_config(name)

		visible = [
			f["fieldname"] for f in cfg["fields"] if f["fieldtype"] not in ("Section Break", "Column Break")
		]
		self.assertEqual(visible, ["first_name", "email", "last_name", "phone"])
		# section + column break markers are present
		self.assertIn("Section Break", [f["fieldtype"] for f in cfg["fields"]])
		self.assertIn("Column Break", [f["fieldtype"] for f in cfg["fields"]])
		# first_name is mandatory on Lead
		first = next(f for f in cfg["fields"] if f["fieldname"] == "first_name")
		self.assertTrue(first["reqd"])
		# hidden Status seeded with a non-empty default
		hidden = {h["fieldname"]: h for h in cfg["hidden_fields"]}
		self.assertIn("status", hidden)
		self.assertTrue(hidden["status"]["default"])

	def test_new_deal_form_seeds_organization(self):
		name = make_form("seed-deal", document_type="CRM Deal")
		cfg = F.get_form_config(name)
		visible = [
			f["fieldname"] for f in cfg["fields"] if f["fieldtype"] not in ("Section Break", "Column Break")
		]
		self.assertIn("organization_name", visible)
		hidden = {h["fieldname"] for h in cfg["hidden_fields"]}
		self.assertIn("status", hidden)

	def test_save_form_persists_edits(self):
		name = make_form("edit-me")
		F.save_form(
			name=name,
			form={
				"title": "Edited",
				"route": "edit-me",
				"document_type": "CRM Lead",
				"description": "hello",
				"submit_button_label": "Go",
				"fields": [{"fieldname": "first_name", "label": "Name", "fieldtype": "Data", "reqd": 1}],
				"hidden_fields": [],
			},
		)
		cfg = F.get_form_config(name)
		self.assertEqual(cfg["title"], "Edited")
		self.assertEqual(cfg["description"], "hello")
		self.assertEqual(cfg["submit_button_label"], "Go")
		self.assertEqual([f["fieldname"] for f in cfg["fields"]], ["first_name"])

	def test_redirect_url_round_trips(self):
		name = make_form("redir")
		F.save_form(
			name=name,
			form={
				"title": "R",
				"route": "redir",
				"document_type": "CRM Lead",
				"redirect_url": "https://example.com/thanks",
				"fields": [],
				"hidden_fields": [],
			},
		)
		self.assertEqual(F.get_form_config(name)["redirect_url"], "https://example.com/thanks")
		self.assertEqual(frappe.db.get_value("Web Form", name, "success_url"), "https://example.com/thanks")

	# ---- publish guard ----

	def test_publish_blocked_when_hidden_default_missing(self):
		name = make_form("pub-guard")
		with self.assertRaises(frappe.ValidationError):
			F.save_form(
				name=name,
				form={
					"title": "P",
					"route": "pub-guard",
					"document_type": "CRM Lead",
					"published": 1,
					"fields": [{"fieldname": "first_name", "fieldtype": "Data", "reqd": 1}],
					"hidden_fields": [{"fieldname": "status", "fieldtype": "Link", "default": ""}],
				},
			)

	def test_set_published_blocked_when_hidden_default_missing(self):
		name = make_form("setpub-guard")
		# stuff a hidden field with a blank default, still a draft
		F.save_form(
			name=name,
			form={
				"title": "P",
				"route": "setpub-guard",
				"document_type": "CRM Lead",
				"published": 0,
				"fields": [{"fieldname": "first_name", "fieldtype": "Data", "reqd": 1}],
				"hidden_fields": [{"fieldname": "status", "fieldtype": "Link", "default": ""}],
			},
		)
		with self.assertRaises(frappe.ValidationError):
			F.set_published(name, 1)

	# ---- Link fields on published forms ----

	def test_publish_refused_for_a_link_guests_cannot_select(self):
		"""Published forms accept Link fields only for records guests may select."""
		name = make_form("link-pub", fields=[{"fieldname": "industry", "fieldtype": "Link"}])

		with self.assertRaisesRegex(frappe.ValidationError, "guests may select"):
			F.set_published(name, 1)
		with self.assertRaisesRegex(frappe.ValidationError, "guests may select"):
			F.save_form(name=name, form={**LINK_FORM, "route": "link-pub", "published": 1})

		F.save_form(
			name=name, form={**LINK_FORM, "route": "link-pub", "published": 1, "fields": [FIRST_NAME]}
		)
		self.assertNotIn("industry", guest_form_fields(name))

	def test_publish_allows_a_link_guests_can_select(self):
		name = make_form("link-ok", fields=[FIRST_NAME])
		with patch.object(
			web_forms, "guest_can_select", side_effect=lambda doctype: doctype == "CRM Industry"
		):
			F.save_form(name=name, form={**LINK_FORM, "route": "link-ok", "published": 1})
			industry = next(
				f for f in settings_ui.get_form_fields("CRM Lead") if f["fieldname"] == "industry"
			)

		self.assertIn("industry", guest_form_fields(name))
		self.assertTrue(industry["guest_can_select"])

	def test_draft_may_keep_a_link_field(self):
		name = make_form("link-draft", fields=[{"fieldname": "industry", "fieldtype": "Link"}])

		self.assertEqual([f["fieldname"] for f in F.get_form_config(name)["fields"]], ["industry"])

	def test_patch_removes_links_guests_cannot_select_from_published_forms(self):
		"""The form stays published with its other fields."""
		name = make_form("link-old", fields=LINK_FORM["fields"])
		frappe.db.set_value("Web Form", name, {"published": 1, "crm_published": 1})

		remove_guest_hidden_links_from_published_forms.execute()
		remove_guest_hidden_links_from_published_forms.execute()

		self.assertEqual(guest_form_fields(name), ["first_name"])
		frappe.set_user("Guest")
		frappe.form_dict.route = "link-old"
		try:
			context = crm_form.get_context(frappe._dict())
		finally:
			frappe.form_dict.pop("route", None)
		self.assertEqual([f["fieldname"] for f in context.fields], ["first_name"])

	def test_patch_cleans_a_form_published_only_on_the_native_flag(self):
		name = make_form("link-native", fields=LINK_FORM["fields"])
		frappe.db.set_value("Web Form", name, {"published": 1, "crm_published": 0})

		remove_guest_hidden_links_from_published_forms.execute()

		self.assertEqual(guest_form_fields(name), ["first_name"])

	def test_patch_unpublishes_a_form_whose_removed_link_was_required(self):
		industry = {"fieldname": "industry", "fieldtype": "Link", "reqd": 1}
		name = make_form("link-reqd", fields=[FIRST_NAME, industry])
		frappe.db.set_value("Web Form", name, {"published": 1, "crm_published": 1})
		other = make_form("link-optional", title="Optional Link", fields=LINK_FORM["fields"])
		frappe.db.set_value("Web Form", other, {"published": 1, "crm_published": 1})

		with patch("frappe.log_error") as log_error:
			remove_guest_hidden_links_from_published_forms.execute()

		self.assertEqual(frappe.db.get_value("Web Form", name, ["published", "crm_published"]), (0, 0))
		self.assertEqual(frappe.db.get_value("Web Form", other, ["published", "crm_published"]), (1, 1))
		self.assertFalse(frappe.db.exists("Web Form Field", {"parent": name, "fieldname": "industry"}))
		log_error.assert_called_once()
		self.assertEqual(log_error.call_args.kwargs["title"], f"Web Form {name} unpublished")
		self.assertIn("industry", log_error.call_args.kwargs["message"])

	# ---- submission enrichment ----

	def test_enrichment_stamps_source_and_hidden_default_on_web_form_insert(self):
		"""A Lead created through the web-form path — the framework's accept() sets
		`in_web_form` and puts the form name in form_dict — is stamped
		Source = Web Form and gets its hidden Status default applied by the
		before_insert hook (enrich_form_submission)."""
		name = make_form("enrich-lead")  # seeds a hidden Status field with a default

		frappe.flags.in_web_form = True
		frappe.form_dict["web_form"] = name
		lead = frappe.get_doc(
			{"doctype": "CRM Lead", "first_name": "Ada", "email": "wf-test-ada@test.invalid"}
		).insert(ignore_permissions=True)

		self.assertEqual(lead.source, "Web Form")
		self.assertTrue(lead.status)  # hidden Status default applied

	def test_enrichment_skipped_without_web_form_flag(self):
		"""Outside the web-form path, the hook is a no-op — a normally created Lead
		is not stamped with the Web Form source."""
		lead = frappe.get_doc(
			{"doctype": "CRM Lead", "first_name": "Bob", "email": "wf-test-bob@test.invalid"}
		).insert(ignore_permissions=True)
		self.assertNotEqual(lead.source, "Web Form")

	def test_hidden_defaults_ignored_when_form_targets_other_doctype(self):
		"""A submission referencing a form for a different doctype must not pull in
		that form's hidden defaults — guards against a spoofed `web_form` param."""
		deal_form = make_form("spoof-deal", document_type="CRM Deal")  # seeds Status = Qualification

		frappe.flags.in_web_form = True
		frappe.form_dict["web_form"] = deal_form  # a Deal form, but we insert a Lead
		lead = frappe.get_doc(
			{"doctype": "CRM Lead", "first_name": "Eve", "email": "wf-test-eve@test.invalid"}
		).insert(ignore_permissions=True)

		# "Qualification" is a Deal status; the guard must keep it off the Lead
		self.assertNotEqual(lead.status, "Qualification")

	def submit_deal_form_as_guest(self, data, extra_fields=()):
		"""Send `data` through the framework's accept() as Guest, then run the job it
		queued, as Guest too. Return the response and the saved deal."""
		from unittest.mock import patch

		from frappe.website.doctype.web_form.web_form import accept

		route = f"guest-deal-{frappe.generate_hash(length=6).lower()}"
		fieldnames = ("first_name", "email", "mobile_no", "organization_name")
		fields = [{"fieldname": f, "fieldtype": "Data"} for f in fieldnames] + list(extra_fields)
		name = make_form(route, document_type="CRM Deal", title=route, fields=fields)
		F.set_published(name, 1)
		frappe.form_dict["web_form"] = name
		frappe.set_user("Guest")
		with patch("frappe.enqueue") as enqueue:
			response = accept(web_form=name, data={"first_name": "Visitor", **data}).as_dict()
		if enqueue.call_args:
			from crm.api.settings.web_forms import link_submitted_people

			link_submitted_people(enqueue.call_args.kwargs["deal"], enqueue.call_args.kwargs["details"])
		frappe.set_user("Administrator")
		return response, frappe.get_doc("CRM Deal", response["name"])

	def make_contact(self, email, mobile_no):
		contact = frappe.get_doc(
			{
				"doctype": "Contact",
				"first_name": "Known Person",
				"email_ids": [{"email_id": email, "is_primary": 1}],
				"phone_nos": [{"phone": mobile_no, "is_primary_mobile_no": 1}],
			}
		).insert(ignore_permissions=True)
		return contact.name

	def make_organization(self, name):
		return frappe.get_doc(
			{
				"doctype": "CRM Organization",
				"organization_name": name,
				"website": "https://known-org-wf.example",
				"annual_revenue": 987654,
				"organization_logo": "/files/known-org-wf-logo.png",
				"company_description": "Known org description WF",
				"linkedin": "https://www.linkedin.com/company/known-org-wf",
			}
		).insert(ignore_permissions=True)

	def assert_no_people(self, response):
		self.assertFalse(response.get("contacts"))
		self.assertFalse(response.get("organization"))
		self.assertFalse(response.get("email"))
		self.assertFalse(response.get("mobile_no"))

	def test_guest_deal_form_answers_the_same_for_known_and_new_people(self):
		"""A guest's response never carries the deal's contact or organization, whether
		the details match existing records or not. The job then links or creates them."""
		contact = self.make_contact("wf-known@test.invalid", "+15550101")
		org = self.make_organization("Known Org WF")

		for data, hidden in (
			({"email": "wf-known@test.invalid"}, "+15550101"),
			({"mobile_no": "+15550101"}, "wf-known@test.invalid"),
		):
			response, deal = self.submit_deal_form_as_guest(data)
			self.assert_no_people(response)
			for value in (contact, "Known Person", hidden):
				self.assertNotIn(value, frappe.as_json(response))
			self.assertEqual([(c.contact, c.is_primary) for c in deal.contacts], [(contact, 1)])

		response, deal = self.submit_deal_form_as_guest({"organization_name": org.name})
		self.assert_no_people(response)
		# website, logo and LinkedIn all carry "known-org-wf"
		for value in ("known-org-wf", "987654", "Known org description"):
			self.assertNotIn(value, frappe.as_json(response))
		self.assertEqual(deal.organization, org.name)

		response, deal = self.submit_deal_form_as_guest(
			{"email": "wf-new-person@test.invalid", "organization_name": "New Org WF"}
		)
		self.assert_no_people(response)
		new_contact = frappe.db.get_value(
			"Contact Email", {"email_id": "wf-new-person@test.invalid"}, "parent"
		)
		self.assertEqual([c.contact for c in deal.contacts], [new_contact])
		self.assertEqual(deal.email, "wf-new-person@test.invalid")
		self.assertEqual(deal.organization, "New Org WF")

	def test_guest_picking_an_organization_gets_none_of_its_fields_back(self):
		"""A form with a public Organization dropdown: the guest's response carries
		nothing fetched or copied from the organization; the job links it."""
		from crm.api.settings.web_forms import grant_guest_select

		grant_guest_select("CRM Organization")
		org = self.make_organization("Picked Org WF")
		organization_field = {"fieldname": "organization", "fieldtype": "Link", "options": "CRM Organization"}

		response, deal = self.submit_deal_form_as_guest({"organization": org.name}, [organization_field])
		self.assert_no_people(response)
		self.assertFalse(response.get("organization_logo"))
		for value in ("known-org-wf", "987654", "Known org description"):
			self.assertNotIn(value, frappe.as_json(response))
		self.assertEqual(deal.organization, org.name)
		self.assertEqual(deal.organization_logo, org.organization_logo)

	def test_link_job_logs_a_failure_against_the_deal(self):
		from unittest.mock import patch

		from crm.api.settings.web_forms import link_submitted_people

		deal = f"CRM-DEAL-MISSING-{frappe.generate_hash(length=6)}"
		with patch("frappe.log_error") as log_error:
			link_submitted_people(deal, {"first_name": "Visitor"})
		self.assertIn(deal, log_error.call_args.kwargs["title"])

	def test_a_sender_who_can_read_people_gets_them_linked_at_once(self):
		contact = self.make_contact("wf-known@test.invalid", "+15550101")
		frappe.flags.in_web_form = True
		deal = frappe.get_doc(
			{"doctype": "CRM Deal", "first_name": "Ada", "email": "wf-known@test.invalid"}
		).insert(ignore_permissions=True)
		self.assertEqual([c.contact for c in deal.contacts], [contact])

	# ---- field conditional logic ----

	def test_save_form_persists_field_conditional_rules(self):
		"""depends_on / mandatory_depends_on / read_only_depends_on authored per field in
		the builder are stored on the Web Form fields and returned by get_form_config, so
		the public page can honour them (same model as the framework's Web Form)."""
		name = make_form(
			"dep-rules",
			fields=[
				{"fieldname": "organization", "fieldtype": "Data"},
				{"fieldname": "website", "fieldtype": "Data", "depends_on": "eval:doc.organization"},
				{
					"fieldname": "phone",
					"fieldtype": "Data",
					"mandatory_depends_on": 'eval:doc.organization == "Acme"',
				},
				{
					"fieldname": "last_name",
					"fieldtype": "Data",
					"read_only_depends_on": "eval:doc.first_name",
				},
			],
			hidden_fields=[],
		)
		by = {f.fieldname: f for f in frappe.get_doc("Web Form", name).web_form_fields}
		self.assertEqual(by["website"].depends_on, "eval:doc.organization")
		self.assertEqual(by["phone"].mandatory_depends_on, 'eval:doc.organization == "Acme"')
		self.assertEqual(by["last_name"].read_only_depends_on, "eval:doc.first_name")
		self.assertFalse(by["organization"].depends_on)

		cfg = {f["fieldname"]: f for f in F.get_form_config(name)["fields"]}
		self.assertEqual(cfg["website"]["depends_on"], "eval:doc.organization")
		self.assertEqual(cfg["phone"]["mandatory_depends_on"], 'eval:doc.organization == "Acme"')
		self.assertEqual(cfg["last_name"]["read_only_depends_on"], "eval:doc.first_name")

	# ---- layout persistence ----

	def test_save_without_fields_key_preserves_layout(self):
		"""An update that omits `fields` (e.g. a settings-only save) keeps the existing
		layout instead of wiping it."""
		name = make_form("keep-layout")
		before = len(F.get_form_config(name)["fields"])
		self.assertTrue(before)  # seeded layout exists

		F.save_form(name=name, form={"title": "Renamed", "route": "keep-layout", "document_type": "CRM Lead"})

		self.assertEqual(len(F.get_form_config(name)["fields"]), before)

	# ---- field allowlist ----

	def test_save_form_rejects_denied_field(self):
		"""A payload can't map an internal field the picker excludes."""
		name = make_form("denied-field")
		with self.assertRaises(frappe.ValidationError):
			F.save_form(
				name=name,
				form={
					"title": "D",
					"route": "denied-field",
					"document_type": "CRM Lead",
					"fields": [{"fieldname": "converted", "fieldtype": "Check"}],
					"hidden_fields": [],
				},
			)

	def test_save_form_rejects_layout_break_shadowing_a_field(self):
		"""A break skips the catalog check, so it must not name a real field."""
		name = make_form("break-shadow")
		with self.assertRaises(frappe.ValidationError):
			F.save_form(
				name=name,
				form={
					"title": "B",
					"route": "break-shadow",
					"document_type": "CRM Lead",
					"fields": [{"fieldname": "converted", "fieldtype": "Section Break"}],
					"hidden_fields": [],
				},
			)

	def test_save_form_rejects_unknown_hidden_field(self):
		"""Only the system-managed mandatory fields may be hidden fields."""
		name = make_form("hidden-denied")
		with self.assertRaises(frappe.ValidationError):
			F.save_form(
				name=name,
				form={
					"title": "H",
					"route": "hidden-denied",
					"document_type": "CRM Lead",
					"fields": [{"fieldname": "first_name", "fieldtype": "Data"}],
					"hidden_fields": [{"fieldname": "converted", "fieldtype": "Check", "default": "1"}],
				},
			)

	def test_save_form_takes_fieldtype_from_catalog(self):
		"""fieldtype and options come from the doctype, not the payload."""
		name = make_form(
			"spoof-type",
			fields=[{"fieldname": "first_name", "fieldtype": "Attach", "options": "User"}],
			hidden_fields=[],
		)
		stored = frappe.get_doc("Web Form", name).web_form_fields[0]
		self.assertEqual(stored.fieldname, "first_name")
		self.assertEqual(stored.fieldtype, "Data")
		self.assertFalse(stored.options)

	# ---- draft dry-run ----

	def test_test_submit_validates_but_creates_nothing(self):
		name = make_form("dry-run")
		before = frappe.db.count("CRM Lead")
		res = F.test_submit_form(name, {"first_name": "Dry"})
		self.assertTrue(res["test"])
		self.assertEqual(frappe.db.count("CRM Lead"), before)
		# still enforces required
		with self.assertRaises(frappe.ValidationError):
			F.test_submit_form(name, {})

	# ---- scope ----

	def test_non_crm_web_form_is_out_of_scope(self):
		"""A Web Form from another module that happens to target CRM Lead must not be
		listed, read, published, or deleted through the CRM forms API."""
		other = frappe.get_doc(
			{
				"doctype": "Web Form",
				"title": "Other App Form",
				"route": "other-app-form",
				"doc_type": "CRM Lead",
				"module": "Core",  # not FCRM
				"is_standard": 0,
				"web_form_fields": [{"fieldname": "first_name", "fieldtype": "Data", "label": "First Name"}],
			}
		).insert(ignore_permissions=True)

		self.assertNotIn(other.name, [f["name"] for f in F.list_forms()])
		with self.assertRaises(frappe.ValidationError):
			F.get_form_config(other.name)
		with self.assertRaises(frappe.ValidationError):
			F.set_published(other.name, 1)
		with self.assertRaises(frappe.ValidationError):
			F.delete_form(other.name)

	# ---- public page: Link options must not corrupt the author's session ----

	def test_link_field_options_preserve_authenticated_session(self):
		"""Rendering a Link field's guest-scoped options for a logged-in author's
		preview must leave the author's live session untouched. Regression for the
		preview-logout bug: frappe.set_user() overwrites session.sid (→ username) and
		wipes session.data, so the enumerate-as-Guest path must snapshot and restore
		them — otherwise the corrupted session is persisted under the real sid and the
		author is demoted to Guest on their next request."""
		from unittest.mock import patch

		from crm.www import crm_form

		# a realistic logged-in author session
		frappe.set_user("Administrator")
		frappe.session.sid = "regression_real_sid"
		frappe.session.data = frappe._dict(
			{
				"user": "Administrator",
				"sid": "regression_real_sid",
				"data": frappe._dict({"session_expiry": "06:00:00", "csrf_token": "tok"}),
			}
		)
		before_user, before_sid, before_data = (
			frappe.session.user,
			frappe.session.sid,
			frappe.session.data,
		)

		# force the guest-enumeration branch (guest_can_select True); the actual
		# query is irrelevant here — we're asserting the session dance is clean
		with (
			patch.object(crm_form, "guest_can_select", return_value=True),
			patch("frappe.get_list", return_value=[]),
		):
			crm_form._link_field_options("CRM Industry")

		self.assertEqual(frappe.session.user, before_user)
		self.assertEqual(frappe.session.sid, before_sid)  # not mangled to the username
		self.assertIs(frappe.session.data, before_data)  # nested data object preserved, not wiped
		self.assertEqual(frappe.session.data.data.get("session_expiry"), "06:00:00")

	def test_link_field_options_skip_switch_for_guest(self):
		"""An anonymous visitor is already in the Guest context, so no session switch
		happens — the query runs directly (set_user is never called)."""
		from unittest.mock import patch

		from crm.www import crm_form

		frappe.set_user("Guest")
		with (
			patch.object(crm_form, "guest_can_select", return_value=True),
			patch("frappe.get_list", return_value=[]),
			patch("frappe.set_user") as mock_set_user,
		):
			crm_form._link_field_options("CRM Industry")
			mock_set_user.assert_not_called()

	# ---- permissions ----

	def test_non_manager_cannot_manage_forms(self):
		# a user without CRM-manager roles, to exercise the permission gate — created
		# in-transaction (no commit) so tearDown's rollback cleans it up
		if not frappe.db.exists("User", "sales-user@example.com"):
			frappe.get_doc(
				{
					"doctype": "User",
					"email": "sales-user@example.com",
					"first_name": "Sales",
					"roles": [{"role": "Sales User"}],
				}
			).insert(ignore_permissions=True)
		frappe.set_user("sales-user@example.com")
		with self.assertRaises(frappe.PermissionError):
			F.list_forms()
		with self.assertRaises(frappe.PermissionError):
			F.save_form(name=None, form={"title": "X", "route": "nope", "document_type": "CRM Lead"})
<<<<<<< HEAD
=======

	# ---- eval: conditions ----

	def save_as(self, user, name, fields):
		frappe.set_user(user)
		try:
			form = {
				"title": "Test Form",
				"route": "cond-roles",
				"document_type": "CRM Lead",
				"fields": fields,
			}
			return F.save_form(name=name, form=form)
		finally:
			frappe.set_user("Administrator")

	def test_a_sales_manager_sets_an_eval_condition(self):
		manager = make_user("form-sales-manager@example.com", "Sales Manager")
		name = make_form("cond-roles", fields=[{"fieldname": "first_name"}])
		fields = [
			{"fieldname": "first_name"},
			{"fieldname": "website", "depends_on": "eval:doc.first_name"},
			{"fieldname": "organization", "mandatory_depends_on": 'eval:doc.website == "A"'},
			{"fieldname": "last_name", "read_only_depends_on": "website"},
		]
		self.save_as(manager, name, fields)

		by = {f.fieldname: f for f in frappe.get_doc("Web Form", name).web_form_fields}
		self.assertEqual(by["website"].depends_on, "eval:doc.first_name")
		self.assertEqual(by["organization"].mandatory_depends_on, 'eval:doc.website == "A"')
		self.assertEqual(by["last_name"].read_only_depends_on, "website")

	def test_no_role_saves_a_condition_that_runs_code(self):
		name = make_form("cond-roles", fields=[{"fieldname": "first_name"}])
		users = [make_user("form-sales-manager@example.com", "Sales Manager"), "Administrator"]
		for user in users:
			for key in ("depends_on", "mandatory_depends_on", "read_only_depends_on"):
				for condition in ("eval:alert(1)", "eval:doc.x = 1", "fn:run", ["eval:alert(1)"]):
					with self.subTest(user=user, key=key, condition=condition):
						with self.assertRaises(frappe.ValidationError):
							self.save_as(user, name, [{"fieldname": "first_name", key: condition}])

	def test_a_form_keeps_no_script_in_its_text(self):
		for script in (
			"Hi <img src=x onerror=alert(1)>",
			"Hi <img src=x onerror=alert(1) ",
			"Hi <script>alert(1)</script>",
		):
			texts = {
				key: script for key in ("title", "description", "submit_button_label", "success_message")
			}
			field = {key: script for key in ("label", "placeholder", "field_description")}
			name = make_form("text-scripts", fields=[{"fieldname": "first_name", **field}], **texts)
			form = frappe.get_doc("Web Form", name)
			saved = [form.get(key) for key in FORM_TEXT_KEYS]
			saved += [form.web_form_fields[0].get(key) for key in FIELD_TEXT_KEYS]
			for text in saved:
				self.assertNotRegex(text or "", r"<script|<[^>]*onerror")
			frappe.delete_doc("Web Form", name)

	def test_plain_form_text_stays_as_written(self):
		text = 'Q&A for teams < 5 & > 2, "free"'
		name = make_form("text-plain", description=text, success_message=text)
		form = frappe.get_doc("Web Form", name)
		self.assertEqual([form.introduction_text, form.success_message], [text, text])

	def test_migrate_cleans_saved_forms(self):
		rows = [{"fieldname": "first_name"}, {"fieldname": "website", "depends_on": "eval:doc.first_name"}]
		name = make_form("cond-migrate", fields=rows)
		row = frappe.get_doc("Web Form", name).web_form_fields[0].name
		code = "eval:alert('<b>1</b>')"
		frappe.db.set_value("Web Form Field", row, "mandatory_depends_on", code)
		frappe.db.set_value("Web Form", name, "introduction_text", "<img src=x onerror=alert(2)>Hello")

		clean_saved_web_forms.execute()
		clean_saved_web_forms.execute()

		first_name, website = frappe.get_doc("Web Form", name).web_form_fields
		self.assertFalse(first_name.mandatory_depends_on)
		self.assertEqual(frappe.db.get_value("Web Form", name, "introduction_text"), '<img src="x">Hello')
		self.assertEqual(website.depends_on, "eval:doc.first_name")
		comments = {"reference_doctype": "Web Form", "reference_name": name, "comment_type": "Comment"}
		[comment] = frappe.get_all("Comment", comments, pluck="content")
		self.assertIn("alert('&lt;b&gt;1&lt;/b&gt;')", comment)

	def test_a_field_name_condition_applies_on_submit(self):
		name = make_form(
			"cond-submit",
			fields=[
				{"fieldname": "first_name", "reqd": 1},
				{"fieldname": "website"},
				{"fieldname": "organization", "mandatory_depends_on": "website"},
			],
			hidden_fields=[],
		)
		frappe.flags.in_web_form = True
		frappe.form_dict["web_form"] = name
		lead = {"doctype": "CRM Lead", "first_name": "Ada", "status": "New"}
		frappe.get_doc(lead).insert(ignore_permissions=True)
		with self.assertRaises(frappe.ValidationError):
			frappe.get_doc({**lead, "website": "https://ada.example"}).insert(ignore_permissions=True)


def make_user(email, role):
	if not frappe.db.exists("User", email):
		frappe.get_doc(
			{"doctype": "User", "email": email, "first_name": role, "roles": [{"role": role}]}
		).insert(ignore_permissions=True)
	return email
>>>>>>> ddd5628 (fix: check web form conditions and text on save)
