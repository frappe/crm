"""Tell users when the docs may describe a newer CRM than the one they run."""

import json

import frappe

from crm import __version__


def get_feature_update() -> dict | None:
	"""Return `{current, available}` when Frappe's weekly check found a newer major or minor CRM release."""
	if frappe.get_system_settings("disable_system_update_notification"):
		return None
	updates = json.loads(frappe.cache.get_value("changelog-update-info") or "{}")
	for update in updates.get("major", []) + updates.get("minor", []):
		# the check may be from before the site was updated
		if update["app_name"] == "crm" and update["current_version"] == __version__:
			return {"current": __version__, "available": update["available_version"]}
	return None
