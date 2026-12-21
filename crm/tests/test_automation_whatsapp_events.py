from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from crm.automation import events
from crm.tests import requires_whatsapp
from crm.tests.test_interactions import make_lead, make_whatsapp_recipient

EVENTS = {"Incoming": "crm.prospect_message_received", "Outgoing": "crm.prospect_message_sent"}


@requires_whatsapp
class TestWhatsAppMessageEvents(IntegrationTestCase):
	def setUp(self):
		self.lead = make_lead()

	def emitted(self, direction, reaction=None) -> list[str]:
		with patch.object(events, "_enabled", return_value=True), patch.object(events, "emit") as emit:
			send_whatsapp(self.lead, direction, reaction)
		return [call.args[0] for call in emit.call_args_list]

	def test_message_emits_its_event(self):
		for direction, event in EVENTS.items():
			with self.subTest(direction=direction):
				emitted = self.emitted(direction)
				self.assertTrue(emitted)
				self.assertEqual(set(emitted), {event})

	def test_reaction_emits_nothing(self):
		for direction in EVENTS:
			with self.subTest(direction=direction):
				self.assertEqual(self.emitted(direction, reaction="👍"), [])

	def test_removed_reaction_emits_nothing(self):
		# removing a reaction stores an empty one; only a message stores none
		for direction in EVENTS:
			with self.subTest(direction=direction):
				self.assertEqual(self.emitted(direction, reaction=""), [])


def send_whatsapp(lead: str, direction: str, reaction: str | None):
	message = frappe.get_doc(
		{
			"doctype": "WA Message",
			"direction": direction,
			"status": "Sent",
			"message": "Hello",
			"reaction": reaction,
			"reference_doctype": "CRM Lead",
			"reference_docname": lead,
			**make_whatsapp_recipient(),
		}
	)
	message.flags.ignore_permissions = True
	with patch.object(type(message), "_send"):
		message.submit()
