"""Sample workflow automations, created disabled with the sample data."""

import frappe

from crm.automation import reference_flows

# internal only: none of them emails anyone or names a user
SAMPLE_FLOWS = (
	reference_flows.profile_scoring,
	reference_flows.engagement_scoring,
	reference_flows.qualified_conversion,
	reference_flows.quiet_deal_nudge,
	reference_flows.closing_soon_reminder,
)


def create_demo_automations() -> list[str]:
	"""Create the sample flows, disabled. Skipped on a site without the automation engine."""
	if not frappe.db.exists("DocType", "Automation Flow"):
		return []
	return [_insert_disabled(build()) for build in SAMPLE_FLOWS]


def _insert_disabled(flow: dict) -> str:
	flow["enabled"] = 0
	return frappe.get_doc(flow).insert(ignore_permissions=True).name


def delete_demo_automations(names: list[str]):
	"""Delete the sample flows that are still there."""
	for name in names:
		frappe.delete_doc("Automation Flow", name, ignore_permissions=True, force=True, ignore_missing=True)
