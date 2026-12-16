import frappe
from frappe import _

from crm.api.me.notifications import get_latest_notifications
from crm.utils import sales_user_only

CRM_ALLOWED_ROLES = ["System Manager", "Sales Manager", "Sales User"]
LANDING_PAGE_KEY = "crm_landing_page"
OPT_OUT_KEY = "crm_morning_digest"  # "0" when the user turned the morning digest off


@frappe.whitelist(methods=["POST"])
@sales_user_only
def set_landing_page(page: str | None = None) -> None:
	"""Set the page CRM opens on for the current user.

	page: a page route name, such as "Deals", or a CRM View Settings name; empty or "Home" for Home.
	"""
	if not page or page == "Home":
		frappe.defaults.clear_user_default(LANDING_PAGE_KEY)
	else:
		frappe.defaults.set_user_default(LANDING_PAGE_KEY, page)


@frappe.whitelist(methods=["POST"])
@sales_user_only
def set_morning_digest(enabled: bool) -> None:
	"""Turn the current user's morning digest email on or off.

	enabled: true to get the digest, false to stop it.
	"""
	if enabled:
		frappe.defaults.clear_user_default(OPT_OUT_KEY)
	else:
		frappe.defaults.set_user_default(OPT_OUT_KEY, "0")


@frappe.whitelist(methods=["GET"])
def get_notifications() -> list[dict]:
	"""The current user's latest 50 CRM notifications, newest first.

	Each row opens `document_type` / `document_name` in CRM: a task's reminder or assignment
	opens the task. `reference_doctype` ("deal" or "lead") and `route_name` are deprecated.
	"""
	return get_latest_notifications(frappe.session.user)


@frappe.whitelist(methods=["GET"])
def get_unread_count() -> int:
	"""How many of the current user's CRM notifications are unread."""
	return frappe.db.count("CRM Notification", {"to_user": frappe.session.user, "read": 0})


@frappe.whitelist(methods=["POST"])
def mark_as_read(doc: str | None = None, docs: list[str] | None = None) -> None:
	"""Mark the current user's unread notifications as read with a single update.

	Saving them one by one sent a realtime event per notification, and every
	open tab reloaded the list for each event. With neither argument, all of them.

	doc: one comment or notification_type_doc whose notifications to mark.
	docs: several of them.
	"""
	user = frappe.session.user
	filters = {"to_user": user, "read": 0}
	docs = [doc] if doc else docs
	if docs:
		names = frappe.get_all(
			"CRM Notification",
			filters=filters,
			or_filters={"comment": ["in", docs], "notification_type_doc": ["in", docs]},
			pluck="name",
		)
		if not names:
			return
		filters["name"] = ["in", names]

	frappe.db.set_value("CRM Notification", filters, "read", 1, update_modified=False)
	frappe.publish_realtime("crm_notification", user=user, after_commit=True)


def get_session_role_flags() -> dict:
	"""The current user's CRM role as flags; throws when the user has no CRM role."""
	roles = set(frappe.get_roles())

	if not roles.intersection(set(CRM_ALLOWED_ROLES)):
		frappe.throw(_("You are not permitted to access CRM resources."), frappe.PermissionError)

	return {
		"is_system_manager": "System Manager" in roles,
		"is_sales_manager": "Sales Manager" in roles and "System Manager" not in roles,
		"is_sales_user": "Sales User" in roles
		and "Sales Manager" not in roles
		and "System Manager" not in roles,
	}
