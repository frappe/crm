from unittest.mock import patch

import frappe
from frappe.core.doctype.data_import.data_import import start_import
from frappe.tests import IntegrationTestCase

from crm.api import settings
from crm.api.setup import channels, owners
from crm.api.setup.lead_owners import LEAD_OWNER_RULE
from crm.tests.test_home import make_user
from crm.tests.test_inbox_unmatched import make_email_account, receive_email
from crm.tests.test_record_api import AgentApiRules

SELLER = "setup.seller@example.com"
OTHER_SELLER = "setup.other@example.com"
NO_CRM_ROLE = "setup.no-role@example.com"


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
