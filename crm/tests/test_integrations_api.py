from unittest.mock import patch

import frappe
from frappe.exceptions import FrappeTypeError
from frappe.tests import IntegrationTestCase
from werkzeug.wrappers import Response

from crm.api import whatsapp as old_whatsapp
from crm.api.integrations import enrichment, erpnext, telephony, ui, whatsapp
from crm.domain_enrichment import api as old_enrichment
from crm.fcrm.doctype.erpnext_crm_settings import erpnext_crm_settings as old_erpnext
from crm.integrations import api as old_integrations
from crm.integrations.exotel import handler as old_exotel
from crm.integrations.twilio import api as old_twilio
from crm.tests.test_record_api import AgentApiRules, DeprecatedPathRules


class TestTelephonyApiRules(AgentApiRules, IntegrationTestCase):
	api_module = telephony
	methods = frozenset(
		{"add_note_to_call_log", "add_task_to_call_log", "get_contact_by_phone_number", "make_a_call"}
	)
	reads = frozenset({"get_contact_by_phone_number"})


class TestErpnextApiRules(AgentApiRules, IntegrationTestCase):
	api_module = erpnext
	methods = frozenset(
		{
			"get_customer_link",
			"get_deal_quotations",
			"get_quotation_url",
			"prefill_quotation_items",
			"check_customer_for_quotation",
		}
	)
	reads = frozenset({"get_deal_quotations", "prefill_quotation_items"})
	# the deal page script asks it through page.call, which posts
	reads_with_post = frozenset({"get_customer_link"})


class TestEnrichmentApiRules(AgentApiRules, IntegrationTestCase):
	api_module = enrichment
	methods = frozenset({"enrich", "retry", "undo", "get_status"})
	reads = frozenset({"get_status"})


class TestWhatsAppApiRules(AgentApiRules, IntegrationTestCase):
	api_module = whatsapp
	methods = frozenset({"get_conversation_elsewhere", "get_held_chats", "move_conversation_here"})
	reads = frozenset({"get_conversation_elsewhere", "get_held_chats"})


class TestIntegrationsUiRules(AgentApiRules, IntegrationTestCase):
	api_module = ui
	methods = frozenset(
		{
			"is_call_integration_enabled",
			"set_default_calling_medium",
			"get_recording_url",
			"generate_access_token",
			"get_product_sync_status",
			"can_view_quotations",
			"can_create_quotations",
			"is_whatsapp_enabled",
			"is_whatsapp_installed",
			"get_enriched_fields",
		}
	)
	reads = frozenset(
		{
			"is_call_integration_enabled",
			"get_recording_url",
			"generate_access_token",
			"get_product_sync_status",
			"can_view_quotations",
			"is_whatsapp_enabled",
			"is_whatsapp_installed",
			"get_enriched_fields",
		}
	)
	# page scripts ask it through page.call, which posts
	reads_with_post = frozenset({"can_create_quotations"})

	def test_set_default_calling_medium_takes_only_a_known_medium(self):
		with self.assertRaises(FrappeTypeError):
			frappe.call("crm.api.integrations.ui.set_default_calling_medium", medium="Skype")


class TestIntegrationsDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = old_integrations
	moved = frozenset(
		{
			"is_call_integration_enabled",
			"set_default_calling_medium",
			"add_note_to_call_log",
			"add_task_to_call_log",
			"get_contact_by_phone_number",
			"get_recording_url",
		}
	)

	def test_removed_twin_is_gone(self):
		self.assertFalse(hasattr(old_integrations, "get_contact_lead_or_deal_from_number"))

	def test_released_helpers_stay_importable(self):
		for name in (
			"find_by_phone",
			"find_contact_by_phone_number",
			"find_contact_lead_or_deal_from_number",
			"get_user_default_calling_medium",
		):
			self.assertTrue(hasattr(old_integrations, name), name)

	def test_old_recording_path_passes_the_stream_through(self):
		response = Response(iter([b"audio"]), mimetype="audio/mpeg")
		with patch("crm.api.integrations.ui.stream_recording", return_value=response) as stream:
			self.assertIs(old_integrations.get_recording_url("CALL-1"), response)
		stream.assert_called_once_with("CALL-1")


class TestExotelDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = old_exotel
	moved = frozenset({"make_a_call"})

	def test_integration_flag_is_not_whitelisted(self):
		self.assertNotIn(old_exotel.is_integration_enabled, frappe.whitelisted)

	def test_webhook_stays_on_its_path(self):
		self.assertIn(old_exotel.handle_request, frappe.whitelisted)
		self.assertFalse(hasattr(old_exotel.handle_request, "replaced_by"))


class TestTwilioDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = old_twilio
	moved = frozenset({"generate_access_token"})

	def test_removed_twin_is_gone(self):
		self.assertFalse(hasattr(old_twilio, "is_enabled"))

	def test_webhooks_stay_post_only_on_their_paths(self):
		for name in (
			"voice",
			"twilio_incoming_call_handler",
			"update_recording_info",
			"update_call_status_info",
		):
			fn = getattr(old_twilio, name)
			self.assertEqual(frappe.allowed_http_methods_for_whitelisted_func[fn], ("POST",), name)
			self.assertFalse(hasattr(fn, "replaced_by"), name)


class TestErpnextDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = old_erpnext
	moved = frozenset(
		{
			"get_product_sync_status",
			"get_customer_link",
			"can_view_quotations",
			"can_create_quotations",
			"get_deal_quotations",
			"get_quotation_url",
			"prefill_quotation_items",
			"check_customer_for_quotation",
		}
	)

	def test_removed_and_unlisted_methods(self):
		self.assertFalse(hasattr(old_erpnext, "dismiss_sync_issue"))
		self.assertNotIn(old_erpnext.get_open_sync_issues, frappe.whitelisted)


class TestEnrichmentDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = old_enrichment
	moved = frozenset({"enrich", "retry", "undo", "get_status", "get_enriched_fields"})


class TestWhatsAppDeprecatedPaths(DeprecatedPathRules, IntegrationTestCase):
	deprecated_module = old_whatsapp
	moved = frozenset({"is_whatsapp_enabled", "is_whatsapp_installed"})
