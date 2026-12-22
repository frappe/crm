from unittest.mock import patch

import frappe
from frappe.core.doctype.data_import.data_import import start_import
from frappe.tests import IntegrationTestCase
from frappe.utils import now_datetime

from crm.api import settings, setup
from crm.api.setup import brand, channels, entry, owners, status, website
from crm.api.setup.lead_owners import LEAD_OWNER_RULE
from crm.api.setup.progress import SetupProgress
from crm.domain_enrichment.result import Email, EnrichmentResult, Field, Method
from crm.tests.test_home import make_user
from crm.tests.test_inbox_unmatched import make_email_account, receive_email
from crm.tests.test_record_api import AgentApiRules

SALES_USER = "setup.sales@example.com"
LATE_ADMIN = "setup.admin@example.com"
FIRST_ADMIN = "setup.first-admin@example.com"
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 32
SELLER = "setup.seller@example.com"
OTHER_SELLER = "setup.other@example.com"
NO_CRM_ROLE = "setup.no-role@example.com"
SALES_MANAGER = "setup.manager@example.com"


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
	methods = frozenset(
		{"get_setup_status", "start_setup", "reopen_welcome", "set_step", "complete_setup", "add_sample_data"}
	)
	reads = frozenset({"get_setup_status"})


class TestSetupBrandApiRules(AgentApiRules, IntegrationTestCase):
	api_module = brand
	methods = frozenset({"read_website", "save_brand"})


class TestSetupPaths(IntegrationTestCase):
	def test_methods_answer_at_the_package_path(self):
		for name in (
			"get_setup_status",
			"start_setup",
			"reopen_welcome",
			"set_step",
			"complete_setup",
			"add_sample_data",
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


class TestSampleData(IntegrationTestCase):
	"""The Flow setup's sample data question: the answer and the data's state live on the server."""

	def test_add_queues_sample_data_and_says_creating(self):
		with (
			patch.object(status, "get_demo_data_state", return_value="none"),
			patch.object(status, "add_demo_data") as add,
		):
			self.assertEqual(setup.add_sample_data(), {"sample_data": "creating"})
		add.assert_called_once()

	def test_add_does_nothing_while_sample_data_is_in_or_coming(self):
		for state in ("ready", "creating"):
			with (
				patch.object(status, "get_demo_data_state", return_value=state),
				patch.object(status, "add_demo_data") as add,
			):
				self.assertEqual(setup.add_sample_data(), {"sample_data": state})
			add.assert_not_called()

	def test_add_needs_a_system_manager(self):
		make_user(SALES_USER, "Sales User")
		frappe.set_user(SALES_USER)
		try:
			self.assertRaises(frappe.PermissionError, setup.add_sample_data)
		finally:
			frappe.set_user("Administrator")

	def test_status_has_the_sample_data_state_and_counts(self):
		with patch("crm.api.setup.overview.get_demo_data_state", return_value="failed"):
			state = setup.get_setup_status()
		self.assertEqual(state["sample_data"], "failed")
		self.assertEqual(set(state["sample_records"]), {"leads", "deals"})

	def test_the_answer_is_a_step_that_is_never_left(self):
		state = setup.set_step("sample_data", "done")
		self.assertEqual(SetupProgress().steps["sample_data"], "done")
		self.assertNotIn("sample_data", state["setup_left"])

	def test_the_describe_card_is_a_step_that_is_never_left(self):
		self.assertNotIn("describe", SetupProgress().left)
		state = setup.set_step("describe", "skipped")
		self.assertEqual(SetupProgress().steps["describe"], "skipped")
		self.assertNotIn("describe", state["setup_left"])

	def test_sample_users_are_not_the_team(self):
		from crm.api.setup import overview, progress

		frappe.db.delete("CRM Invitation", {"status": "Pending"})
		User = frappe.qb.DocType("User")
		frappe.qb.update(User).set(User.enabled, 0).where(User.name.notin(["Administrator", "Guest"])).run()
		make_user(SELLER, "Sales User")
		make_user(OTHER_SELLER, "Sales User")
		sellers = frappe.get_all("User", filters={"email": ["in", [SELLER, OTHER_SELLER]]}, pluck="name")
		frappe.db.set_value("User", {"name": ["in", sellers]}, "enabled", 1)
		self.assertTrue(progress.has_team())

		sample_user = frappe.db.get_value("User", {"email": SELLER})
		with (
			patch("crm.demo.users.demo_user_ids", return_value={SELLER: sample_user}),
			patch.object(overview, "demo_user_ids", return_value={SELLER: sample_user}),
		):
			self.assertNotIn(sample_user, [user.name for user in overview.get_users()])
			self.assertFalse(progress.has_team())


class TestFlowSetupGate(IntegrationTestCase):
	def setUp(self):
		set_settings(setup_completed=0, setup_started_on=now_datetime())
		self.first_admin = make_user(FIRST_ADMIN, "System Manager")
		self.enterContext(patch.object(entry, "is_flow_available", return_value=True))

	def tearDown(self):
		frappe.set_user("Administrator")

	def test_system_manager_on_a_new_site_is_eligible(self):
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
		# off the Flow path no step is left; steps left reopen the setup chat (test_setup_left)
		set_settings(setup_completed=1, setup_mode=None, setup_steps=None)
		frappe.set_user(self.first_admin)
		self.assertFalse(entry.is_flow_setup_eligible())

	def test_a_later_system_manager_gets_the_chat_too(self):
		frappe.set_user(make_user(LATE_ADMIN, "System Manager"))
		self.assertTrue(entry.is_flow_setup_eligible())

	def test_administrator_gets_the_chat_too(self):
		frappe.set_user("Administrator")
		self.assertTrue(entry.is_flow_setup_eligible())

	def test_other_roles_get_guided_setup(self):
		for user in (make_user(SALES_USER, "Sales User"), make_user(SALES_MANAGER, "Sales Manager")):
			frappe.set_user(user)
			self.assertFalse(entry.is_flow_setup_eligible(), user)

	def test_a_later_system_manager_continues_the_run_in_a_chat_of_their_own(self):
		frappe.set_user(self.first_admin)
		first_session = make_flow_session()
		setup.start_setup("flow", first_session)
		setup.set_step("website", "done")
		self.assertEqual(setup.get_setup_status()["setup_flow_session"], first_session)

		frappe.set_user(make_user(LATE_ADMIN, "System Manager"))
		state = setup.get_setup_status()
		# the first admin's chat cannot be read here, but the steps are the site's
		self.assertEqual((state["setup_mode"], state["setup_flow_session"]), ("flow", None))
		self.assertEqual(state["setup_steps"]["website"], "done")
		late_session = make_flow_session()
		self.assertEqual(setup.start_setup("flow", late_session)["setup_flow_session"], late_session)
		with self.assertRaises(frappe.PermissionError):
			setup.start_setup("flow", first_session)

		frappe.set_user(self.first_admin)
		self.assertIsNone(setup.get_setup_status()["setup_flow_session"])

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
		# an admin whose page opens while the agent can answer leaves the Flow setup as it is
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

	def test_reopen_welcome_clears_the_mode_and_session_only(self):
		set_settings(setup_mode="guided", setup_flow_session="old-session")
		setup.set_step("website", "done")
		set_settings(brand_name="Acme")
		with (
			patch.object(status, "is_flow_setup_eligible", return_value=True),
			patch("crm.demo.data.discard_demo_data") as discard_demo_data,
		):
			state = setup.reopen_welcome()
		self.assertIsNone(state["setup_mode"])
		self.assertIsNone(state["setup_flow_session"])
		self.assertEqual(state["setup_steps"], {"website": "done"})
		progress = SetupProgress()
		self.assertEqual((progress.mode, progress.flow_session), (None, None))
		self.assertEqual(progress.steps, {"website": "done"})
		self.assertEqual(frappe.db.get_single_value("FCRM Settings", "brand_name"), "Acme")
		# demo data stays: the setup chat asks whether to keep it
		discard_demo_data.assert_not_called()

	def test_reopen_welcome_needs_an_eligible_user(self):
		set_settings(setup_mode="guided")
		with patch.object(status, "is_flow_setup_eligible", return_value=False):
			self.assertRaises(frappe.ValidationError, setup.reopen_welcome)
		self.assertEqual(SetupProgress().mode, "guided")

	def test_reopen_welcome_is_refused_once_setup_is_complete(self):
		set_settings(setup_mode="flow", setup_completed=1)
		self.assertRaises(frappe.ValidationError, setup.reopen_welcome)
		with patch.object(status, "is_flow_setup_eligible", return_value=True):
			self.assertRaises(frappe.ValidationError, setup.reopen_welcome)
		self.assertEqual(SetupProgress().mode, "flow")

	def test_reopen_welcome_is_refused_to_sales_managers(self):
		set_settings(setup_mode="guided")
		frappe.set_user(make_user(SALES_MANAGER, "Sales Manager"))
		with patch.object(status, "is_flow_setup_eligible", return_value=True):
			self.assertRaises(frappe.PermissionError, setup.reopen_welcome)
		frappe.set_user("Administrator")
		self.assertEqual(SetupProgress().mode, "guided")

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
			frappe.FrappeTypeError, frappe.call, "crm.api.setup.set_step", step="whatsapp", status="done"
		)

	def test_complete_ends_setup(self):
		set_settings(setup_mode="flow")
		state = setup.complete_setup()
		self.assertTrue(state["setup_completed"])
		self.assertEqual(frappe.db.get_single_value("FCRM Settings", "setup_completed"), 1)
		self.assertRaises(frappe.ValidationError, setup.start_setup, "guided")
		self.capture.assert_called_once_with("setup_finished", "crm", properties={"setup_mode": "flow"})

	def test_complete_shuts_the_describe_card_for_a_reopened_chat(self):
		set_settings(setup_mode="flow")
		with patch("crm.api.setup.status.is_flow_setup_eligible", return_value=True):
			setup.complete_setup(skip=True)
		self.assertEqual(SetupProgress().steps, {"describe": "skipped"})

		set_settings(setup_completed=0, setup_steps=frappe.as_json({"describe": "done"}))
		setup.complete_setup()
		self.assertEqual(SetupProgress().steps, {"describe": "done"})

	def test_a_setup_started_before_the_describe_card_goes_on_step_by_step(self):
		from crm.patches.v1_0.skip_describe_card_for_started_setup import execute

		execute()
		self.assertEqual(SetupProgress().steps, {}, "a fresh run keeps the card")
		set_settings(setup_steps=frappe.as_json({"website": "done"}))
		execute()
		self.assertEqual(SetupProgress().steps, {"website": "done", "describe": "skipped"})
		set_settings(setup_steps=frappe.as_json({"website": "done", "describe": "done"}))
		execute()
		self.assertEqual(SetupProgress().steps["describe"], "done")
		set_settings(setup_completed=1, setup_steps=None)
		execute()
		self.assertEqual(SetupProgress().steps, {"describe": "skipped"})

	def test_skip_after_setup_ended_changes_nothing(self):
		set_settings(setup_mode="flow")
		setup.complete_setup()
		with patch("crm.api.setup.status.is_flow_setup_eligible", return_value=True):
			state = setup.complete_setup(skip=True)
		self.assertTrue(state["setup_completed"])
		self.capture.assert_called_once_with("setup_finished", "crm", properties={"setup_mode": "flow"})

	def test_only_system_managers_run_setup(self):
		frappe.set_user(make_user(SALES_USER, "Sales User"))
		for call in (setup.get_setup_status, setup.complete_setup, lambda: setup.set_step("team", "done")):
			self.assertRaises(frappe.PermissionError, call)
		self.assertRaises(frappe.PermissionError, setup.save_brand, "Acme")


class TestRestartPage(IntegrationTestCase):
	def setUp(self):
		frappe.db.delete("Web Page", {"route": status.RESTART_PAGE})

	def tearDown(self):
		frappe.set_user("Administrator")

	def make_page(self, published=1):
		frappe.get_doc(
			doctype="Web Page", title="Restart setup", route=status.RESTART_PAGE, published=published
		).insert(ignore_permissions=True)

	def test_a_system_manager_without_website_manager_sees_the_page(self):
		self.make_page()
		admin = make_user("setup.restart-admin@example.com", "System Manager")
		frappe.get_doc("User", admin).remove_roles("Website Manager")
		frappe.set_user(admin)
		self.assertTrue(setup.get_setup_status()["has_restart_page"])

	def test_no_published_page_is_no_row(self):
		self.assertFalse(status.has_restart_page())
		self.make_page(published=0)
		self.assertFalse(status.has_restart_page())

	def test_a_sales_user_gets_none(self):
		self.make_page()
		frappe.set_user(make_user(SALES_USER, "Sales User"))
		self.assertFalse(status.has_restart_page())


class TestSetupStatus(IntegrationTestCase):
	def test_status_shape(self):
		state = setup.get_setup_status()
		expected = {
			"setup_completed": bool,
			"setup_mode": (str, type(None)),
			"setup_flow_session": (str, type(None)),
			"setup_steps": dict,
			"setup_left": list,
			"flow_setup_eligible": bool,
			"suggested_website": str,
			"brand": dict,
			"email_accounts": list,
			"forms": list,
			"users": list,
			"invitations": list,
			"lead_owner_rules": list,
			"unowned_leads": int,
			"deal_stages": list,
			"currency": (str, type(None)),
			"lead_statuses": list,
			"lead_sources": list,
			"lost_reasons": list,
			"sample_data": str,
			"sample_records": dict,
			"has_restart_page": bool,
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
		for stage in state["deal_stages"]:
			self.assertEqual(set(stage), {"name", "type", "color", "deals"})

	def test_forms_carry_their_doc_type(self):
		from crm.tests.test_form_api import make_form

		lead_form = make_form("setup-status-lead-form", title="Setup Status Lead Form")
		deal_form = make_form("setup-status-deal-form", "CRM Deal", title="Setup Status Deal Form")
		forms = {form["name"]: form for form in setup.get_setup_status()["forms"]}
		self.assertEqual(set(forms[lead_form]), {"name", "title", "route", "doc_type", "published"})
		self.assertEqual(forms[lead_form]["doc_type"], "CRM Lead")
		self.assertEqual(forms[deal_form]["doc_type"], "CRM Deal")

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


class TestSetupChannelsApiRules(AgentApiRules, IntegrationTestCase):
	api_module = channels
	methods = frozenset(
		{"finish_email_setup", "get_lead_candidates", "create_leads_from_senders", "add_import_notes"}
	)
	reads = frozenset({"get_lead_candidates"})


class TestSetupOwnersApiRules(AgentApiRules, IntegrationTestCase):
	api_module = owners
	methods = frozenset({"save_lead_owner_rule", "assign_unowned_leads"})


class TestEmailLeads(IntegrationTestCase):
	def setUp(self):
		self.account = make_email_account()
		frappe.db.set_value("Email Account", self.account, "create_lead_from_incoming_email", 1)

	def test_finish_email_setup_keeps_new_senders_out_of_leads(self):
		frappe.db.set_value("Email Account", self.account, "enable_incoming", 1)
		result = channels.finish_email_setup(self.account)
		self.assertEqual(result["name"], self.account)
		self.assertTrue(result["default_incoming"])
		self.assertFalse(result["default_outgoing"])
		self.assertFalse(result["create_lead_from_incoming_email"])
		self.assertEqual(
			frappe.db.get_value("Email Account", self.account, "create_lead_from_incoming_email"), 0
		)

	def test_candidates_are_one_row_per_sender_latest_first(self):
		self.turn_off_new_senders()
		receive_email(self.account, sender="Ana Silva <Ana@Acme.example>", minutes=1, subject="Old")
		receive_email(self.account, sender="ana@acme.example", minutes=3, subject="Latest")
		receive_email(self.account, sender="bo@beta.example", minutes=2, sender_full_name="Bo Li")
		rows = channels.get_lead_candidates(self.account)
		self.assertEqual([row["email"] for row in rows], ["ana@acme.example", "bo@beta.example"])
		self.assertEqual(rows[0]["subject"], "Latest")
		self.assertEqual(rows[0]["messages"], 2)
		self.assertEqual(set(rows[0]), {"email", "sender_name", "subject", "last_message_at", "messages"})
		self.assertEqual(len(channels.get_lead_candidates(self.account, limit=1)), 1)

	def test_candidates_leave_out_machine_mail_users_leads_and_other_accounts(self):
		self.turn_off_new_senders()
		make_user(SELLER, "Sales User")
		frappe.get_doc({"doctype": "CRM Lead", "first_name": "Cy", "email": "cy@gamma.example"}).insert()
		receive_email(self.account, sender="no-reply@service.example")
		receive_email(self.account, sender=SELLER)
		receive_email(self.account, sender="cy@gamma.example")
		receive_email(make_email_account(), sender="di@delta.example")
		self.assertEqual(channels.get_lead_candidates(self.account), [])

	def test_candidates_match_a_lead_email_in_any_case(self):
		self.turn_off_new_senders()
		frappe.get_doc({"doctype": "CRM Lead", "first_name": "Ana", "email": "Ana@Acme.example"}).insert()
		receive_email(self.account, sender="ana@acme.example")
		self.assertEqual(channels.get_lead_candidates(self.account), [])

	def test_candidates_need_write_on_the_mailbox(self):
		frappe.set_user(make_user(SELLER, "Sales User", "Inbox User"))
		self.addCleanup(frappe.set_user, "Administrator")
		with self.assertRaises(frappe.PermissionError):
			channels.get_lead_candidates(self.account)

	def test_create_leads_moves_mail_and_turns_on_new_senders(self):
		self.turn_off_new_senders()
		first = receive_email(self.account, sender="ana@acme.example", minutes=1)
		second = receive_email(self.account, sender="ana@acme.example", minutes=2)
		result = channels.create_leads_from_senders(self.account, ["Ana@Acme.example", "nobody@x.example"])
		self.assertEqual(len(result["leads"]), 1)
		lead = frappe.get_doc("CRM Lead", result["leads"][0]["name"])
		self.assertEqual((lead.email, lead.first_name, lead.last_name), ("ana@acme.example", "Ana", "Silva"))
		self.assertEqual(result["skipped"], ["nobody@x.example"])
		self.assertTrue(result["create_lead_from_incoming_email"])
		for email in (first, second):
			self.assertEqual(frappe.db.get_value("Communication", email.name, "reference_name"), lead.name)
		self.assertEqual(channels.get_lead_candidates(self.account), [])

	def test_create_leads_skips_senders_with_a_lead_and_can_keep_new_senders_out(self):
		self.turn_off_new_senders()
		receive_email(self.account, sender="ana@acme.example")
		channels.create_leads_from_senders(self.account, ["ana@acme.example"])
		result = channels.create_leads_from_senders(
			self.account, ["ana@acme.example"], create_lead_from_incoming_email=False
		)
		self.assertEqual((result["leads"], result["skipped"]), ([], ["ana@acme.example"]))
		self.assertFalse(result["create_lead_from_incoming_email"])

	def test_create_leads_needs_write_on_the_mailbox(self):
		self.turn_off_new_senders()
		frappe.set_user(make_user(SELLER, "Sales User"))
		self.addCleanup(frappe.set_user, "Administrator")
		with self.assertRaises(frappe.PermissionError):
			channels.create_leads_from_senders(self.account, [])

	def turn_off_new_senders(self):
		frappe.db.set_value("Email Account", self.account, "create_lead_from_incoming_email", 0)


class TestFormLinks(IntegrationTestCase):
	def test_save_form_returns_the_public_url_and_embed_code(self):
		route = f"setup-{frappe.generate_hash(length=6)}"
		result = settings.save_form(None, {"title": 'Say "hi"', "route": route, "document_type": "CRM Lead"})
		self.assertTrue(result["public_url"].endswith(f"/crm-form/{route}"))
		self.assertIn(f'src="{result["public_url"]}?embed=1"', result["embed_code"])
		self.assertIn('title="Say &quot;hi&quot;"', result["embed_code"])


class TestImportNotes(IntegrationTestCase):
	def test_adds_one_note_per_imported_lead_once(self):
		data_import = import_leads(
			"First Name,Email,Remarks\nAna,ana.import@example.com,Met at the fair\nBo,bo.import@example.com,\n"
		)
		result = channels.add_import_notes(data_import, "Remarks")
		self.assertEqual(result, {"notes": 1, "queued": False})
		lead = frappe.db.get_value("CRM Lead", {"email": "ana.import@example.com"})
		note = frappe.get_all(
			"FCRM Note", filters={"reference_docname": lead}, fields=["title", "content", "reference_doctype"]
		)
		self.assertEqual(note[0].title, "Remarks")
		self.assertIn("Met at the fair", note[0].content)
		self.assertEqual(channels.add_import_notes(data_import, "Remarks")["notes"], 0)

	def test_an_unknown_column_fails(self):
		data_import = import_leads("First Name,Email\nCy,cy.import@example.com\n")
		with self.assertRaises(frappe.ValidationError):
			channels.add_import_notes(data_import, "Remarks")


class TestLeadOwners(IntegrationTestCase):
	def setUp(self):
		make_user(SELLER, "Sales User")
		make_user(OTHER_SELLER, "Sales User")
		frappe.delete_doc_if_exists("Assignment Rule", LEAD_OWNER_RULE, force=True)
		# the site's own rules would give the test leads owners
		for rule in frappe.get_all(
			"Assignment Rule", {"document_type": "CRM Lead", "disabled": 0}, pluck="name"
		):
			frappe.db.set_value("Assignment Rule", rule, "disabled", 1)
		frappe.clear_cache(doctype="CRM Lead")

	def test_rule_takes_turns_for_new_leads_with_no_owner(self):
		result = owners.save_lead_owner_rule([SELLER, OTHER_SELLER])
		self.assertEqual(
			result,
			{
				"name": LEAD_OWNER_RULE,
				"rule": "Round Robin",
				"users": [SELLER, OTHER_SELLER],
				"disabled": False,
				"invitees": [],
			},
		)
		rule = frappe.get_doc("Assignment Rule", LEAD_OWNER_RULE)
		self.assertEqual((rule.document_type, rule.assign_condition), ("CRM Lead", "not lead_owner"))
		self.assertEqual(len(rule.assignment_days), 7)
		lead = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Rule"}).insert()
		self.assertIn(frappe.db.get_value("CRM Lead", lead.name, "lead_owner"), {SELLER, OTHER_SELLER})

	def test_no_users_turns_the_rule_off_and_keeps_it(self):
		self.assertTrue(owners.save_lead_owner_rule([])["disabled"])
		self.assertFalse(frappe.db.exists("Assignment Rule", LEAD_OWNER_RULE))
		owners.save_lead_owner_rule([SELLER], "Load Balancing")
		result = owners.save_lead_owner_rule([])
		self.assertEqual(
			(result["disabled"], result["users"], result["rule"]), (True, [SELLER], "Load Balancing")
		)

	def test_people_who_are_not_crm_users_fail(self):
		make_user(NO_CRM_ROLE)
		for users in ([NO_CRM_ROLE], ["invited.only@example.com"]):
			with self.assertRaises(frappe.ValidationError):
				owners.save_lead_owner_rule(users)
			with self.assertRaises(frappe.ValidationError):
				owners.assign_unowned_leads(users)

	def test_unowned_leads_are_shared_out_in_turn(self):
		frappe.db.set_value("CRM Lead", {"lead_owner": ("is", "not set")}, "lead_owner", "Administrator")
		names = [
			frappe.get_doc({"doctype": "CRM Lead", "first_name": f"L{i}"}).insert().name for i in range(3)
		]
		result = owners.assign_unowned_leads([SELLER, OTHER_SELLER])
		self.assertEqual(result, {"assigned": 3, "failed": [], "remaining": 0})
		owners_by_lead = dict(
			frappe.get_all("CRM Lead", {"name": ("in", names)}, ["name", "lead_owner"], as_list=True)
		)
		self.assertEqual([owners_by_lead[name] for name in names], [SELLER, OTHER_SELLER, SELLER])
		self.assertTrue(frappe.db.exists("ToDo", {"reference_name": names[1], "allocated_to": OTHER_SELLER}))

	def test_lost_leads_are_left_and_a_failing_lead_does_not_stop_the_rest(self):
		frappe.db.set_value("CRM Lead", {"lead_owner": ("is", "not set")}, "lead_owner", "Administrator")
		lost = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Lost"}).insert()
		lost_status = frappe.db.get_value("CRM Lead Status", {"type": "Lost"}) or make_lost_status()
		frappe.db.set_value("CRM Lead", lost.name, "status", lost_status)
		own_email = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Self", "email": SELLER}).insert()
		other = frappe.get_doc({"doctype": "CRM Lead", "first_name": "Other"}).insert()
		result = owners.assign_unowned_leads([SELLER])
		self.assertEqual(result, {"assigned": 1, "failed": [own_email.name], "remaining": 0})
		self.assertEqual(frappe.db.get_value("CRM Lead", other.name, "lead_owner"), SELLER)
		self.assertFalse(frappe.db.get_value("CRM Lead", own_email.name, "lead_owner"))
		self.assertFalse(frappe.db.get_value("CRM Lead", lost.name, "lead_owner"))


def make_lost_status() -> str:
	return (
		frappe.get_doc({"doctype": "CRM Lead Status", "lead_status": "Setup Lost", "type": "Lost"})
		.insert()
		.name
	)


def import_leads(csv: str) -> str:
	file = frappe.get_doc(
		{"doctype": "File", "file_name": f"leads-{frappe.generate_hash(length=6)}.csv", "content": csv}
	).insert(ignore_permissions=True)
	data_import = frappe.get_doc(
		{
			"doctype": "Data Import",
			"reference_doctype": "CRM Lead",
			"import_type": "Insert New Records",
			"import_file": file.file_url,
		}
	).insert(ignore_permissions=True)
	# the importer commits each row; keep the rows inside the test's rollback
	with patch.object(frappe.db, "commit"):
		start_import(data_import.name)
	return data_import.name
