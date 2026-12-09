# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

"""CRM automation actions.

Registered through the `automation_actions` hook. Each one delegates to CRM domain logic -
the engine only supplies the resolved target document and the step's params.
"""

from typing import ClassVar

import frappe
from frappe import _

try:
	from frappe.automation_engine.actions.base import (
		USER_CONTROL,
		AutomationAction,
		AutomationParamError,
		render_value,
	)
	from frappe.automation_engine.actions.core import resolve_recipients
except ImportError:  # automation engine ships with frappe v16+
	USER_CONTROL = render_value = resolve_recipients = None
	AutomationAction = object
	AutomationParamError = Exception

from crm.automation.scoring import adjust_lead_score, set_lead_temperature, temperature_options
from crm.fcrm.doctype.crm_lead.crm_lead import convert_to_deal, existing_deal


def require_doctype(doctype, allowed, label):
	"""`applicable_doctypes` only filters by the flow's DocType - a step aimed at a record
	alias has to be checked against that alias' DocType, at save time and again at run time."""
	if doctype and doctype not in allowed:
		raise AutomationParamError(
			_("{0} must act on {1}, not {2}").format(label, " or ".join(allowed), doctype),
			fieldname="target",
		)


def is_trusted(rule) -> bool:
	"""Whether a System Manager built the flow. A frappe that cannot tell only lets a System
	Manager save one."""
	try:
		from frappe.automation_engine.actions.base import is_trusted_flow
	except ImportError:
		return True
	return is_trusted_flow(rule)


def as_list(value) -> list:
	"""A JSON param reaches an action as a list, as the JSON text the builder saved, or as one
	bare value; iterating the text form would send one character per recipient."""
	if not value:
		return []
	if isinstance(value, str):
		parsed = frappe.parse_json(value) if value.strip().startswith("[") else value
		return list(parsed) if isinstance(parsed, list) else [parsed]
	return list(value) if isinstance(value, list | tuple) else [value]


def parse_overrides(overrides) -> dict:
	"""Field overrides reach the action as a dict or as the JSON text the builder saved."""
	if isinstance(overrides, str):
		overrides = frappe.parse_json(overrides)
	if not overrides:
		return {}
	if not isinstance(overrides, dict):
		raise AutomationParamError(_("Deal field overrides must be a JSON object"), fieldname="deal")
	return overrides


class AdjustLeadScore(AutomationAction):
	action_type = "AdjustLeadScore"
	label = "Adjust Lead Score"
	description = "Add to or subtract from a Lead's score."
	applicable_doctypes: ClassVar[list] = ["CRM Lead"]
	output_schema: ClassVar[dict] = {
		"old_value": {"fieldtype": "Int"},
		"new_value": {"fieldtype": "Int"},
		"delta": {"fieldtype": "Int"},
	}
	params_schema: ClassVar[list] = [
		{"fieldname": "amount", "label": "Amount", "fieldtype": "Int", "reqd": 1},
		{"fieldname": "reason", "label": "Reason", "fieldtype": "Data"},
		{"fieldname": "min_score", "label": "Minimum Score", "fieldtype": "Int"},
		{"fieldname": "max_score", "label": "Maximum Score", "fieldtype": "Int"},
	]

	def validate(self, params, doctype):
		require_doctype(doctype, ["CRM Lead"], self.label)
		if not params.get("amount"):
			raise AutomationParamError(_("Amount is required"), fieldname="amount")
		bounds = (params.get("min_score"), params.get("max_score"))
		if all(bound not in (None, "") for bound in bounds) and int(bounds[0]) > int(bounds[1]):
			raise AutomationParamError(_("Minimum score is above the maximum"), fieldname="min_score")

	def execute(self, doc, params, context):
		require_doctype(doc and doc.doctype, ["CRM Lead"], self.label)
		return adjust_lead_score(
			doc,
			params["amount"],
			reason=params.get("reason"),
			min_score=params.get("min_score"),
			max_score=params.get("max_score"),
		)


class SetLeadTemperature(AutomationAction):
	action_type = "SetLeadTemperature"
	label = "Set Lead Temperature"
	description = "Mark a Lead Cold, Warm or Hot."
	applicable_doctypes: ClassVar[list] = ["CRM Lead"]
	output_schema: ClassVar[dict] = {"old_value": {"fieldtype": "Data"}, "new_value": {"fieldtype": "Data"}}
	params_schema: ClassVar[list] = [
		{
			"fieldname": "temperature",
			"label": "Temperature",
			"fieldtype": "Select",
			"options": "Cold\nWarm\nHot",
			"reqd": 1,
		}
	]

	def validate(self, params, doctype):
		require_doctype(doctype, ["CRM Lead"], self.label)
		if params.get("temperature") not in temperature_options():
			raise AutomationParamError(_("Choose a lead temperature"), fieldname="temperature")

	def execute(self, doc, params, context):
		require_doctype(doc and doc.doctype, ["CRM Lead"], self.label)
		return set_lead_temperature(doc, params["temperature"])


class ConvertLeadToDeal(AutomationAction):
	action_type = "ConvertLeadToDeal"
	label = "Convert Lead to Deal"
	description = "Convert a qualified Lead into a Deal."
	applicable_doctypes: ClassVar[list] = ["CRM Lead"]
	output_schema: ClassVar[dict] = {
		"destination_reference": {"doctype": "CRM Deal", "cardinality": "one"},
		"contact": {"doctype": "Contact"},
		"organization": {"doctype": "CRM Organization"},
	}
	params_schema: ClassVar[list] = [
		{
			"fieldname": "if_converted",
			"label": "If Already Converted",
			"fieldtype": "Select",
			"options": "Return Existing\nFail",
			"default": "Return Existing",
		},
		{
			"fieldname": "existing_contact",
			"label": "Existing Contact",
			"fieldtype": "Link",
			"options": "Contact",
			"templatable": 1,
		},
		{
			"fieldname": "existing_organization",
			"label": "Existing Organization",
			"fieldtype": "Link",
			"options": "CRM Organization",
			"templatable": 1,
		},
		{"fieldname": "deal", "label": "Deal Field Overrides", "fieldtype": "JSON"},
	]

	def validate(self, params, doctype):
		require_doctype(doctype, ["CRM Lead"], self.label)
		if params.get("if_converted") not in (None, "", "Return Existing", "Fail"):
			raise AutomationParamError(_("Unsupported conversion policy"), fieldname="if_converted")
		self._validate_overrides(params.get("deal"))

	def _validate_overrides(self, overrides):
		"""A misspelt Deal field is silently dropped at run time, so catch it in the builder."""
		meta = frappe.get_meta("CRM Deal")
		for fieldname in parse_overrides(overrides):
			if not meta.has_field(fieldname):
				raise AutomationParamError(_("CRM Deal has no field {0}").format(fieldname), fieldname="deal")

	def output_doctype(self, params):
		return "CRM Deal"

	def execute(self, doc, params, context):
		require_doctype(doc and doc.doctype, ["CRM Lead"], self.label)
		reused = existing_deal(doc.name)
		deal = convert_to_deal(
			doc.name,
			deal=self._overrides(doc, params, context),
			existing_contact=render_value(params.get("existing_contact"), doc, context),
			existing_organization=render_value(params.get("existing_organization"), doc, context),
			if_converted=params.get("if_converted") or "Return Existing",
		)
		return self._result(doc, deal, reused)

	def _overrides(self, doc, params, context) -> dict:
		overrides = parse_overrides(params.get("deal"))
		return {field: render_value(value, doc, context) for field, value in overrides.items()}

	def _result(self, lead, deal, reused) -> dict:
		deal_doc = frappe.get_doc("CRM Deal", deal)
		return {
			"detail": _("Reused Deal {0}").format(deal) if reused else _("Created Deal {0}").format(deal),
			"destination_reference": {"doctype": "CRM Deal", "name": deal},
			"contact": deal_doc.contacts[0].contact if deal_doc.contacts else None,
			"organization": deal_doc.organization,
			"reused": bool(reused),
		}


class SendEmailToRecord(AutomationAction):
	action_type = "SendCRMEmail"
	label = "Email the Lead or Deal"
	description = "Send an email to the record's own address."
	applicable_doctypes: ClassVar[list] = ["CRM Lead", "CRM Deal"]
	required_permission: ClassVar[str] = "email"
	output_schema: ClassVar[dict] = {"communication": {"doctype": "Communication"}}
	params_schema: ClassVar[list] = [
		{
			"fieldname": "email_template",
			"label": "Email Template",
			"fieldtype": "Link",
			"options": "Email Template",
		},
		{"fieldname": "subject", "label": "Subject", "fieldtype": "Data"},
		{"fieldname": "message", "label": "Message", "fieldtype": "Text Editor"},
		{
			"fieldname": "sender",
			"label": "Send as",
			"fieldtype": "Link",
			"options": "User",
			"description": "Leave empty to send from the default outgoing account.",
		},
	]

	def validate(self, params, doctype):
		require_doctype(doctype, self.applicable_doctypes, self.label)
		if not (params.get("email_template") or params.get("subject")):
			raise AutomationParamError(_("Pick a template or write a subject"), fieldname="email_template")
		if params.get("email_template") and not frappe.db.exists("Email Template", params["email_template"]):
			raise AutomationParamError(_("Unknown Email Template"), fieldname="email_template")

	def check_permission(self, params, doctype, user=None):
		super().check_permission(params, doctype, user)
		if params.get("sender") and params["sender"] != (user or frappe.session.user):
			raise AutomationParamError(_("You can only send email as yourself"), fieldname="sender")

	def execute(self, doc, params, context):
		from frappe.core.doctype.communication.email import make

		require_doctype(doc and doc.doctype, self.applicable_doctypes, self.label)
		recipient = doc.get("email") if doc else None
		if not recipient:
			raise AutomationParamError(_("{0} has no email address").format(doc.doctype if doc else ""))
		sender = self._sender(params, context)
		subject, message = self._content(doc, params, context)
		# an email a flow sends is not a person's reply, so the customer is still waiting on one
		frappe.flags.crm_automated_email = True
		try:
			sent = make(
				doctype=doc.doctype,
				name=doc.name,
				subject=subject,
				content=message,
				recipients=recipient,
				communication_type="Communication",
				send_email=True,
				sender=sender and frappe.utils.get_mail_sender(sender),
			)
		finally:
			frappe.flags.crm_automated_email = False
		return {
			"detail": _("Emailed {0}: {1}").format(recipient, subject),
			"communication": sent.get("name"),
			"recipient": recipient,
			"sender": sender,
		}

	def _sender(self, params, context):
		sender = params.get("sender")
		if sender and sender != frappe.session.user and not is_trusted((context or {}).get("rule")):
			frappe.throw(_("A flow can only send email as the user who built it"), frappe.PermissionError)
		return sender

	def _content(self, doc, params, context):
		if not params.get("email_template"):
			return params.get("subject"), params.get("message") or ""
		# Rendered against `doc` so templates read the same `{{ doc.field }}` way they do
		# everywhere else in Frappe.
		template = frappe.get_doc("Email Template", params["email_template"])
		values = {"doc": doc, "target": doc}
		rule = (context or {}).get("rule")
		if not is_trusted(rule):
			from frappe.automation_engine.actions.base import plain_values

			# the template is trusted, but the flow's author picked what it is rendered with
			values = plain_values(values, rule)
		return template.get_formatted_subject(values), template.get_formatted_response(values)


class SendCRMNotification(AutomationAction):
	action_type = "SendCRMNotification"
	label = "Notify in CRM"
	description = "Send an in-app notification to CRM's notification bell."
	applicable_doctypes: ClassVar[list] = ["CRM Lead", "CRM Deal"]
	required_permission: ClassVar[str] = "read"
	params_schema: ClassVar[list] = [
		{
			"fieldname": "recipients",
			"label": "Recipients",
			"fieldtype": "JSON",
			"reqd": 1,
			"control": USER_CONTROL,
			"options_source": "notification_recipients",
		},
		{
			"fieldname": "notification_text",
			"label": "Notification",
			"fieldtype": "Data",
			"reqd": 1,
			"templatable": True,
			"description": "The line shown in the notification list.",
		},
		{
			"fieldname": "message",
			"label": "Message",
			"fieldtype": "Text Editor",
			"templatable": True,
		},
	]

	def validate(self, params, doctype):
		require_doctype(doctype, self.applicable_doctypes, self.label)
		if not as_list(params.get("recipients")):
			raise AutomationParamError(_("At least one recipient is required"), fieldname="recipients")
		if not params.get("notification_text"):
			raise AutomationParamError(_("Write the notification text"), fieldname="notification_text")

	def execute(self, doc, params, context):
		require_doctype(doc and doc.doctype, self.applicable_doctypes, self.label)
		recipients = resolve_recipients(as_list(params.get("recipients")), doc)
		if not recipients:
			return _("No recipients to notify")
		text = render_value(params.get("notification_text") or "", doc, context)
		message = render_value(params.get("message") or "", doc, context)
		for user in recipients:
			self._notify(doc, user, text, message)

		emails = dict(
			frappe.get_all(
				"User", filters={"name": ("in", recipients)}, fields=["name", "email"], as_list=True
			)
		)

		return _("Notified {0}").format(
			", ".join(
				user if user in frappe.STANDARD_USERS else emails.get(user) or user for user in recipients
			)
		)

	def _notify(self, doc, user, text, message):
		"""Written straight rather than through `notify_user`, which drops a notification a user
		would send themselves - an automation notifies whoever the flow names, the actor included."""
		frappe.get_doc(
			{
				"doctype": "CRM Notification",
				"from_user": frappe.session.user,
				"to_user": user,
				"type": "Automation",
				"notification_text": text,
				"message": message,
				"notification_type_doctype": doc.doctype,
				"notification_type_doc": doc.name,
				"reference_doctype": doc.doctype,
				"reference_name": doc.name,
			}
		).insert(ignore_permissions=True)


CRM_ACTIONS = [
	AdjustLeadScore,
	SetLeadTemperature,
	ConvertLeadToDeal,
	SendEmailToRecord,
	SendCRMNotification,
]
