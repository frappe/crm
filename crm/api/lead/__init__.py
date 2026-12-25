from typing import Literal

import frappe
from frappe import _

from crm.api.lead import conversion

IfConverted = Literal["Fail", "Return Existing", "Create"]


@frappe.whitelist(methods=["POST"])
def convert_to_deal(
	lead: str,
	deal: dict | None = None,
	existing_contact: str | None = None,
	existing_organization: str | None = None,
	if_converted: IfConverted = "Fail",
) -> str:
	"""Convert a lead into a deal and mark the lead converted; return the deal's name.

	Makes the deal, and a contact and an organization from the lead's details unless existing
	ones are given. Needs write access to the lead. A lead with a Lost status cannot convert.
	lead: the CRM Lead's name.
	deal: CRM Deal fields to set on the new deal, such as {"deal_value": 5000}.
	existing_contact: a Contact to link to the deal instead of one made from the lead.
	existing_organization: a CRM Organization to link instead of one made from the lead.
	if_converted: for a lead that is already converted: "Fail" (the default) refuses,
	  "Return Existing" returns its first deal, and "Create" makes another deal.
	"""
	return conversion.convert(
		lead,
		deal=deal,
		existing_contact=existing_contact,
		existing_organization=existing_organization,
		if_converted=if_converted,
	)


@frappe.whitelist(methods=["POST"])
def create_lead_from_call_log(call_log: str, lead_details: dict | None = None) -> str:
	"""Create a lead from a call log and link the call to it; return the lead's name.

	Needs write access to the call log and create access to CRM Lead.
	call_log: the CRM Call Log's name.
	lead_details: CRM Lead fields to set, such as {"first_name": "Asha"}; other keys are
	  ignored. The lead owner defaults to the user, the mobile number to the call's `from`.
	"""
	if not call_log:
		frappe.throw(_("A valid call log is required."), frappe.ValidationError)
	call_doc = frappe.get_doc("CRM Call Log", call_log)

	if not call_doc.has_permission("write"):
		frappe.throw(_("You are not permitted to update this call log."), frappe.PermissionError)

	if not frappe.has_permission("CRM Lead", "create"):
		frappe.throw(_("You are not permitted to create leads."), frappe.PermissionError)

	lead = frappe.new_doc("CRM Lead")
	valid_fieldnames = [df.fieldname for df in frappe.get_meta("CRM Lead").fields]
	details = {key: value for key, value in (lead_details or {}).items() if key in valid_fieldnames}
	details["lead_owner"] = details.get("lead_owner") or frappe.session.user
	details["mobile_no"] = details.get("mobile_no") or call_doc.get("from") or ""
	if not details.get("first_name"):
		details["first_name"] = _("Lead from call {0}").format(details["mobile_no"] or call_doc.name)

	lead.update(details)
	lead.insert()

	call_doc.link_with_reference_doc("CRM Lead", lead.name)
	# write on the call is checked above; a lead made for another owner is not the user's to edit
	call_doc.save(ignore_permissions=True)

	return lead.name
