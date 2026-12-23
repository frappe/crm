import os

import frappe
from frappe.utils import get_build_version as get_assets_version


@frappe.whitelist(methods=["GET"])
def get_build_version() -> str | None:
	"""The version of the site's current frontend build, or None when it has none.

	It changes with every build. An open tab compares it with the `build_version` of its boot
	to find out that the site was updated.
	"""
	# without assets.json Frappe answers with a new random string each time
	if not os.path.exists(os.path.join(frappe.local.sites_path, "assets", "assets.json")):
		return None
	return get_assets_version()
