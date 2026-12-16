import subprocess
import sys

from frappe.tests import UnitTestCase

# modules that crm.api imports, or that import crm.api, while crm.api is still loading
FIRST_IMPORTS = (
	"crm.api.record",
	"crm.api.record.ui",
	"crm.api.activities",
	"crm.api.activity",
	"crm.api.activity.activities",
	"crm.api.activity.interactions",
	"crm.api.inbox",
	"crm.api.inbox.writers",
	"crm.api.activity.ui",
	"crm.api.comment",
	"crm.api.email",
	"crm.api.deal",
	"crm.api.deal.ui",
	"crm.api.exchange_rate",
	"crm.api.lead",
	"crm.api.lead.conversion",
	"crm.api.contact",
	"crm.api.contact.deal_sync",
	"crm.api.contact.ui",
	"crm.api.session",
	"crm.api.team",
	"crm.api.team.roles",
	"crm.api.team.ui",
	"crm.api.team.users",
	"crm.api.user",
	"crm.api.me",
	"crm.api.me.notifications",
	"crm.api.me.ui",
	"crm.api.notifications",
	"crm.api.customize",
	"crm.api.customize.ui",
	"crm.api.home",
	"crm.api.home.ui",
	"crm.api.dashboard",
	"crm.api.dashboard.ui",
	"crm.api.dashboard.digest",
	"crm.api.digest",
	"crm.api.settings",
	"crm.api.settings.ui",
	"crm.api.settings.web_forms",
	"crm.api.form",
	"crm.api.search",
	"crm.api.search.ui",
	"crm.api.command_palette",
	"crm.api.assignment_rule",
	"crm.api.trial_feedback",
	"crm.demo.api",
	"crm.demo.data",
	"crm.fcrm.doctype.fcrm_settings.fcrm_settings",
	"crm.form_layout.store",
	"crm.page_scripts.apps",
	"crm.page_scripts.context",
	"crm.page_scripts.names",
	"crm.fcrm.doctype.crm_call_log.crm_call_log",
	"crm.fcrm.doctype.crm_deal.api",
	"crm.fcrm.doctype.crm_deal.crm_deal",
	"crm.fcrm.doctype.crm_lead.crm_lead",
	"crm.fcrm.doctype.crm_products.crm_products",
	"crm.fcrm.doctype.crm_fields_layout.crm_fields_layout",
	"crm.fcrm.doctype.crm_invitation.crm_invitation",
	"crm.fcrm.doctype.crm_form_script.crm_form_script",
	"crm.fcrm.doctype.fcrm_note.fcrm_note",
	"crm.api.integrations.enrichment",
	"crm.api.integrations.erpnext",
	"crm.api.integrations.telephony",
	"crm.api.integrations.ui",
	"crm.api.whatsapp",
	"crm.domain_enrichment.api",
	"crm.fcrm.doctype.erpnext_crm_settings.erpnext_crm_settings",
	"crm.integrations.api",
	"crm.integrations.exotel.handler",
	"crm.integrations.twilio.api",
)


class TestImportOrder(UnitTestCase):
	def test_each_module_imports_first_in_a_new_process(self):
		"""A worker or test run whose first CRM import is one of these must not hit an import cycle."""
		for module in FIRST_IMPORTS:
			result = subprocess.run(
				[sys.executable, "-c", f"import {module}"], capture_output=True, text=True, check=False
			)
			self.assertEqual(result.returncode, 0, f"{module}: {result.stderr[-500:]}")
