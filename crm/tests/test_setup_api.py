from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import add_days, now_datetime

from crm.api import setup
from crm.api.setup import brand, entry, status, website
from crm.api.setup.progress import SetupProgress
from crm.domain_enrichment.result import Email, EnrichmentResult, Field, Method
from crm.tests.test_home import make_user
from crm.tests.test_record_api import AgentApiRules

SALES_USER = "setup.sales@example.com"
LATE_ADMIN = "setup.admin@example.com"
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 32


def set_settings(**values):
	frappe.db.set_single_value("FCRM Settings", values)


def make_flow_session():
	# a plain row: Flow's controller wants a chat model, and only the owner matters here
	session = frappe.get_doc(doctype="Flow Session", agent=frappe.db.get_value("Flow Agent", {}, "name"))
	session.name = frappe.generate_hash(length=10)
	session.owner = frappe.session.user
	session.db_insert()
	return session.name


class TestSetupStatusApiRules(AgentApiRules, IntegrationTestCase):
	api_module = status
	methods = frozenset({"get_setup_status", "start_setup", "set_step", "complete_setup"})
	reads = frozenset({"get_setup_status"})


class TestSetupBrandApiRules(AgentApiRules, IntegrationTestCase):
	api_module = brand
	methods = frozenset({"read_website", "save_brand"})


class TestSetupPaths(IntegrationTestCase):
	def test_methods_answer_at_the_package_path(self):
		for name in (
			"get_setup_status",
			"start_setup",
			"set_step",
			"complete_setup",
			"read_website",
			"save_brand",
		):
			self.assertIn(frappe.get_attr(f"crm.api.setup.{name}"), frappe.whitelisted, name)

	def test_new_sites_are_marked_by_their_own_install_hook(self):
		# "Restore defaults" runs crm.install.after_install again, so the marker must not live there
		hooks = frappe.get_hooks("after_install", app_name="crm")
		self.assertIn("crm.install.mark_setup_started", hooks)
		set_settings(setup_started_on=None)
		frappe.get_attr("crm.install.mark_setup_started")()
		self.assertTrue(frappe.db.get_single_value("FCRM Settings", "setup_started_on"))


class TestFlowSetupGate(IntegrationTestCase):
	def setUp(self):
		set_settings(setup_completed=0, setup_started_on=now_datetime())
		self.first_admin = entry.get_first_system_manager()
		self.enterContext(patch.object(entry, "is_flow_available", return_value=True))

	def tearDown(self):
		frappe.set_user("Administrator")

	def test_first_system_manager_on_a_new_site_is_eligible(self):
		frappe.set_user(self.first_admin)
		self.assertTrue(entry.is_flow_setup_eligible())

	def test_old_sites_keep_guided_setup(self):
		frappe.set_user(self.first_admin)
		# a cast would read both an empty value and a missing row as 0001-01-01
		set_settings(setup_started_on=None)
		self.assertFalse(entry.is_flow_setup_eligible())
		frappe.db.delete("Singles", {"doctype": "FCRM Settings", "field": "setup_started_on"})
		self.assertFalse(entry.is_flow_setup_eligible())

	def test_finished_setup_is_not_offered_again(self):
		set_settings(setup_completed=1)
		frappe.set_user(self.first_admin)
		self.assertFalse(entry.is_flow_setup_eligible())

	def test_later_system_managers_and_administrator_get_guided_setup(self):
		frappe.set_user(make_user(LATE_ADMIN, "System Manager"))
		self.assertFalse(entry.is_flow_setup_eligible())
		frappe.set_user("Administrator")
		self.assertFalse(entry.is_flow_setup_eligible())

	def test_first_system_manager_is_the_oldest_enabled_one(self):
		make_user(LATE_ADMIN, "System Manager")
		frappe.db.set_value("User", LATE_ADMIN, "creation", add_days(now_datetime(), -100000))
		self.assertEqual(entry.get_first_system_manager(), LATE_ADMIN)
		frappe.db.set_value("User", LATE_ADMIN, "enabled", 0)
		self.assertNotEqual(entry.get_first_system_manager(), LATE_ADMIN)

	def test_boot_carries_the_flag(self):
		from crm.www.crm import get_boot

		frappe.set_user(self.first_admin)
		self.assertIs(get_boot()["flow_setup_eligible"], True)


class TestDemoData(IntegrationTestCase):
	"""Demo data fills the whole site, so who opens the page must not decide it."""

	def setUp(self):
		set_settings(setup_completed=0, setup_started_on=now_datetime(), setup_mode=None)

	def test_new_site_waits_for_the_first_admins_pick_when_flow_can_chat(self):
		with patch.object(entry, "is_setup_agent_ready", return_value=True):
			self.assertFalse(entry.should_queue_demo_data())
			set_settings(setup_mode="flow")
			self.assertFalse(entry.should_queue_demo_data())
			set_settings(setup_mode="guided")
			self.assertTrue(entry.should_queue_demo_data())

	def test_new_site_without_flow_gets_demo_data_as_before(self):
		with patch.object(entry, "is_setup_agent_ready", return_value=False):
			self.assertTrue(entry.should_queue_demo_data())

	def test_old_site_gets_demo_data_as_before(self):
		set_settings(setup_started_on=None)
		with patch.object(entry, "is_setup_agent_ready", return_value=True):
			self.assertTrue(entry.should_queue_demo_data())

	def test_finished_setup_gets_none(self):
		set_settings(setup_completed=1, setup_started_on=None)
		self.assertFalse(entry.should_queue_demo_data())


class TestFallBackToGuidedSetup(IntegrationTestCase):
	def setUp(self):
		set_settings(
			setup_completed=0,
			setup_started_on=now_datetime(),
			setup_mode="flow",
			setup_flow_session="session-1",
		)
		self.queue_demo_data = self.enterContext(patch("crm.demo.data.queue_demo_data"))

	def tearDown(self):
		frappe.set_user("Administrator")

	def test_site_that_lost_flow_goes_on_in_guided_setup_once(self):
		with patch.object(entry, "is_setup_agent_ready", return_value=False):
			entry.fall_back_to_guided_setup()
			entry.fall_back_to_guided_setup()
		state = SetupProgress().as_dict()
		self.assertEqual((state["setup_mode"], state["setup_flow_session"]), ("guided", None))
		self.queue_demo_data.assert_called_once()
		self.assertTrue(entry.should_queue_demo_data())

	def test_flow_path_stays_while_the_agent_can_answer(self):
		# a later admin is not eligible, but must not end the first admin's Flow setup
		frappe.set_user(make_user(LATE_ADMIN, "System Manager"))
		with patch.object(entry, "is_setup_agent_ready", return_value=True):
			entry.fall_back_to_guided_setup()
		self.assertEqual(SetupProgress().mode, "flow")
		self.queue_demo_data.assert_not_called()

	def test_finished_setup_is_left_alone(self):
		set_settings(setup_completed=1)
		with patch.object(entry, "is_setup_agent_ready", return_value=False):
			entry.fall_back_to_guided_setup()
		self.assertEqual(SetupProgress().mode, "flow")


class TestFlowAvailable(IntegrationTestCase):
	def test_flow_needs_the_setup_agent(self):
		frappe.db.delete("Flow Agent", {"name": entry.SETUP_AGENT})
		self.assertFalse(entry.is_flow_available())


class TestSetupProgress(IntegrationTestCase):
	def setUp(self):
		set_settings(
			setup_completed=0,
			setup_started_on=now_datetime(),
			setup_mode=None,
			setup_steps=None,
			setup_flow_session=None,
		)
		self.capture = self.enterContext(patch("crm.api.setup.progress.capture"))

	def tearDown(self):
		frappe.set_user("Administrator")

	def test_flow_start_keeps_the_session_and_sends_no_demo_data(self):
		with (
			patch.object(status, "is_flow_setup_eligible", return_value=True),
			patch("crm.demo.data.queue_demo_data") as queue_demo_data,
		):
			state = setup.start_setup("flow", make_flow_session())
			second = make_flow_session()
			again = setup.start_setup("flow", second)
		self.assertEqual(state["setup_mode"], "flow")
		self.assertEqual(again["setup_flow_session"], second)
		queue_demo_data.assert_not_called()
		self.capture.assert_called_once_with("setup_started", "crm", properties={"setup_mode": "flow"})

	def test_flow_start_takes_only_the_users_own_session(self):
		session = make_flow_session()
		frappe.db.set_value("Flow Session", session, "owner", SALES_USER)
		with patch.object(status, "is_flow_setup_eligible", return_value=True):
			self.assertRaises(frappe.PermissionError, setup.start_setup, "flow", session)

	def test_guided_start_drops_the_session(self):
		set_settings(setup_mode="flow", setup_flow_session="old-session")
		with patch("crm.demo.data.queue_demo_data"):
			state = setup.start_setup("guided", "ignored")
		self.assertIsNone(state["setup_flow_session"])

	def test_flow_start_needs_an_eligible_user(self):
		with patch.object(status, "is_flow_setup_eligible", return_value=False):
			self.assertRaises(frappe.ValidationError, setup.start_setup, "flow")

	def test_guided_start_queues_demo_data_once(self):
		with patch("crm.demo.data.queue_demo_data") as queue_demo_data:
			setup.start_setup("guided")
			setup.start_setup("guided")
		queue_demo_data.assert_called_once()
		self.capture.assert_not_called()

	def test_steps_are_stored_and_sent_with_guided_step_names(self):
		set_settings(setup_mode="flow")
		setup.set_step("website", "done")
		state = setup.set_step("team", "skipped")
		self.assertEqual(state["setup_steps"], {"website": "done", "team": "skipped"})
		self.assertEqual(SetupProgress().steps, {"website": "done", "team": "skipped"})
		self.capture.assert_any_call(
			"setup_step_completed", "crm", properties={"step": "set_brand", "setup_mode": "flow"}
		)
		self.capture.assert_any_call(
			"setup_step_skipped", "crm", properties={"step": "invite_team", "setup_mode": "flow"}
		)

	def test_unknown_step_is_refused(self):
		self.assertRaises(
			frappe.FrappeTypeError, frappe.call, "crm.api.setup.set_step", step="pipeline", status="done"
		)

	def test_complete_ends_setup(self):
		set_settings(setup_mode="flow")
		state = setup.complete_setup()
		self.assertTrue(state["setup_completed"])
		self.assertEqual(frappe.db.get_single_value("FCRM Settings", "setup_completed"), 1)
		self.assertRaises(frappe.ValidationError, setup.start_setup, "guided")
		self.capture.assert_called_once_with("setup_finished", "crm", properties={"setup_mode": "flow"})

	def test_only_system_managers_run_setup(self):
		frappe.set_user(make_user(SALES_USER, "Sales User"))
		for call in (setup.get_setup_status, setup.complete_setup, lambda: setup.set_step("team", "done")):
			self.assertRaises(frappe.PermissionError, call)
		self.assertRaises(frappe.PermissionError, setup.save_brand, "Acme")


class TestSetupStatus(IntegrationTestCase):
	def test_status_shape(self):
		state = setup.get_setup_status()
		expected = {
			"setup_completed": bool,
			"setup_mode": (str, type(None)),
			"setup_flow_session": (str, type(None)),
			"setup_steps": dict,
			"flow_setup_eligible": bool,
			"suggested_website": str,
			"brand": dict,
			"email_accounts": list,
			"forms": list,
			"users": list,
			"invitations": list,
			"lead_owner_rules": list,
			"unowned_leads": int,
		}
		self.assertEqual(set(state), set(expected))
		for key, kind in expected.items():
			self.assertIsInstance(state[key], kind, key)
		self.assertEqual(set(state["brand"]), {"brand_name", "brand_logo", "favicon"})
		for user in state["users"]:
			self.assertEqual(set(user), {"name", "full_name", "role"})
			self.assertNotEqual(user["name"], "Administrator")
		for rule in state["lead_owner_rules"]:
			self.assertEqual(set(rule), {"name", "rule", "disabled", "users"})

	def test_unowned_leads_counts_open_leads_with_no_owner(self):
		from crm.api.setup.overview import count_unowned_leads

		before = count_unowned_leads()
		lost = frappe.db.get_value("CRM Lead Status", {"type": "Lost"}, "name")
		for lead_status in (frappe.db.get_value("CRM Lead Status", {"type": "Open"}, "name"), lost):
			lead = frappe.get_doc(doctype="CRM Lead", first_name="Unowned", status=lead_status)
			lead.db_insert()
			# other modules count every lead (test_dashboard), so never leave these behind
			self.addCleanup(frappe.db.delete, "CRM Lead", {"name": lead.name})
		self.assertEqual(count_unowned_leads(), before + 1)

	def test_system_manager_without_website_manager_can_read_it(self):
		self.addCleanup(frappe.set_user, "Administrator")
		user = make_user("setup.sysmanager@example.com", "System Manager")
		frappe.get_doc("User", user).remove_roles("Website Manager")
		frappe.set_user(user)
		self.assertNotIn("Website Manager", frappe.get_roles())
		self.assertIsInstance(setup.get_setup_status()["forms"], list)

	def test_lists_are_bounded(self):
		state = setup.get_setup_status()
		for key in ("email_accounts", "forms", "users", "invitations", "lead_owner_rules"):
			self.assertLessEqual(len(state[key]), 50, key)

	def test_suggested_website_skips_free_mail(self):
		self.addCleanup(frappe.set_user, "Administrator")
		frappe.set_user(make_user("someone@acme-setup.example", "System Manager"))
		self.assertEqual(website.get_suggested_website(), "acme-setup.example")
		frappe.set_user(make_user("someone.setup@gmail.com", "System Manager"))
		self.assertEqual(website.get_suggested_website(), "")


class TestReadWebsite(IntegrationTestCase):
	def test_result_is_mapped_and_the_crawl_is_small(self):
		result = EnrichmentResult(
			website="https://acme.example",
			company_name=Field("Acme"),
			description=Field("Tools for teams"),
			logo=Field("https://acme.example/apple-touch-icon.png", method=Method.FAVICON),
			image=Field("https://acme.example/logo.svg", method=Method.JSON_LD),
			emails=[Email(f"team{i}@acme.example") for i in range(5)],
			pages_crawled=[
				{"url": "https://acme.example/", "status": 200, "error": ""},
				{"url": "https://acme.example/contact-us", "status": 200, "error": ""},
			],
		)
		with patch("crm.domain_enrichment.pipeline.run", return_value=result) as run:
			found = setup.read_website("acme.example")
		cfg = run.call_args.args[1]
		self.assertEqual((cfg.setting("max_pages"), cfg.setting("max_depth")), (3, 1))
		self.assertEqual(cfg.setting("request_timeout"), 5)
		self.assertEqual(found["brand_name"], "Acme")
		result.brand_name = Field("Acme Tools")
		with patch("crm.domain_enrichment.pipeline.run", return_value=result):
			self.assertEqual(setup.read_website("acme.example")["brand_name"], "Acme Tools")
		# an SVG logo is left out: it could run script once served from /files
		self.assertEqual(found["brand_logo"], "https://acme.example/apple-touch-icon.png")
		self.assertEqual(found["logo_options"], ["https://acme.example/apple-touch-icon.png"])
		self.assertEqual(len(found["emails"]), 3)
		self.assertEqual(found["contact_url"], "https://acme.example/contact-us")

	def test_bad_address_is_refused(self):
		self.assertRaises(frappe.ValidationError, setup.read_website, "ftp://acme.example")


class TestSaveBrand(IntegrationTestCase):
	def test_uploaded_files_are_kept_as_they_are(self):
		set_settings(favicon="/files/old.ico")
		saved = setup.save_brand("  Acme  ", "/files/acme.png")
		self.assertEqual(
			saved, {"brand_name": "Acme", "brand_logo": "/files/acme.png", "favicon": "/files/old.ico"}
		)
		self.assertEqual(frappe.db.get_single_value("FCRM Settings", "brand_name"), "Acme")

	def test_empty_value_removes_an_image(self):
		set_settings(brand_logo="/files/old.png")
		saved = setup.save_brand("Acme", "")
		self.assertFalse(saved["brand_logo"])

	def test_web_images_are_copied_into_a_file(self):
		with patch.object(website, "download_image", return_value=(PNG, ".png")):
			saved = setup.save_brand("Acme", "https://acme.example/logo.png", None)
		file = frappe.get_doc("File", {"file_url": saved["brand_logo"]})
		self.assertEqual((file.attached_to_doctype, file.is_private), ("FCRM Settings", 0))

	def test_other_values_are_refused(self):
		self.assertRaises(frappe.ValidationError, setup.save_brand, "Acme", "data:image/png;base64,AAAA")
		self.assertRaises(frappe.ValidationError, setup.save_brand, "  ")

	def test_only_raster_images_are_taken(self):
		self.assertEqual(website.get_image_extension("https://a.example/x", "image/png; q=1"), ".png")
		self.assertEqual(
			website.get_image_extension("https://a.example/x.ico", "application/octet-stream"), ".ico"
		)
		self.assertIsNone(website.get_image_extension("https://a.example/x.svg", "image/svg+xml"))
		self.assertIsNone(website.get_image_extension("https://a.example/x.png", "text/html"))
