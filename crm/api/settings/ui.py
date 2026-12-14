import frappe
from frappe import _
from frappe.integrations.frappe_providers.cloud_settings import is_v2_site
from frappe.permissions import get_valid_perms

from crm.api.discovery import ui_only
from crm.api.settings import web_forms
from crm.demo import data as demo_data
from crm.integrations.trial_feedback import queue_feedback

MAX_HOSTS_TO_CHECK = 50


@frappe.whitelist(methods=["GET", "POST"])
@ui_only
@frappe.read_only()
@frappe.validate_and_sanitize_search_inputs
def permitted_doctype_query(
	doctype: str, txt: str, searchfield: str, start: int, page_len: int, filters: dict | None = None
) -> list[list[str]]:
	"""Link query: the document types an automation may be built on.

	Returns `[[name], ...]`: the types the user's roles let them read, or create when
	filters.ptype is "create". Frappe's Link search calls it with these arguments.
	doctype: the Link's doctype (DocType).
	txt: the text typed in the Link.
	searchfield: the field searched; not used.
	start: the first row to return.
	page_len: how many rows to return.
	filters: {"ptype": "create"} for types the user can create.
	"""
	ptype = "create" if (filters or {}).get("ptype") == "create" else "read"
	matches = [[name] for name in get_permitted_doctypes(ptype) if (txt or "").lower() in name.lower()]
	return matches[start : start + page_len]


@frappe.whitelist(methods=["POST"])
@ui_only
def clear_demo_data() -> None:
	"""Delete the demo data. It can be restored from FCRM Settings. Needs a manager."""
	frappe.only_for(["Sales Manager", "System Manager"], True)
	demo_data.clear_demo_data()


@frappe.whitelist(methods=["GET"])
@ui_only
@frappe.read_only()
def get_form_fields(document_type: str) -> list[dict]:
	"""Return the fields a CRM web form may collect, for the builder's field picker.

	document_type: CRM Lead or CRM Deal.
	"""
	web_forms.check_manager(booking_editors=True)
	return web_forms.get_mappable_fields(document_type)


@frappe.whitelist(methods=["GET"])
@ui_only
@frappe.read_only()
def get_hidden_seed(document_type: str) -> list[dict]:
	"""Return the required fields a visitor does not fill, with their default value.

	document_type: CRM Lead or CRM Deal.
	"""
	web_forms.check_manager(booking_editors=True)
	return web_forms.get_hidden_seed(document_type)


@frappe.whitelist(methods=["GET"])
@ui_only
@frappe.read_only()
def link_field_guest_access(doctype: str) -> dict:
	"""Return whether guests can select records of `doctype` in a public Link field.

	doctype: the Link field's target.
	"""
	web_forms.check_manager(booking_editors=True)
	return {"doctype": doctype, "guest_can_select": web_forms.guest_can_select(doctype)}


@frappe.whitelist(methods=["POST"])
@ui_only
def grant_guest_link_access(doctype: str) -> dict:
	"""Let guests select records of `doctype`, so a public Link field lists them.

	Anyone with the form link then sees those record names.
	doctype: a Link target of CRM Lead or CRM Deal.
	"""
	web_forms.check_manager()
	return web_forms.grant_guest_select(doctype)


@frappe.whitelist(methods=["GET", "POST"])
@ui_only
@frappe.read_only()
def hosts_without_google(users: list[str]) -> list[str]:
	"""Return the hosts whose Google Calendar is not connected to the CRM.

	Google cannot block their slots or give their meetings a Meet link.
	users: the hosts to check; only the first 50 CRM users count.
	"""
	return get_hosts_without_google(get_booking_hosts(users))


@frappe.whitelist(methods=["GET", "POST"])
@ui_only
@frappe.read_only()
def google_status(users: list[str]) -> dict:
	"""Return the Google Calendar setup for a booking page's settings.

	Keys: configured, can_set_up, unconnected (hosts) and my_calendar.
	users: the page's hosts; only the first 50 CRM users count.
	"""
	users = get_booking_hosts(users)
	configured = bool(frappe.db.get_single_value("Google Settings", "enable"))
	return {
		"configured": configured,
		"can_set_up": "System Manager" in frappe.get_roles(),
		"unconnected": get_hosts_without_google(users) if configured else users,
		"my_calendar": frappe.db.get_value("Google Calendar", {"user": frappe.session.user}, "name"),
	}


@frappe.whitelist(methods=["POST"])
@ui_only
def submit_trial_feedback(
	reasons: list[str] | None = None, note: str | None = None, contact_requested: bool = False
) -> None:
	"""Send trial feedback to Frappe, retried until it lands. Needs a System Manager.

	reasons: the reasons picked in the dialog.
	note: the free text.
	contact_requested: the user wants Frappe to get in touch.
	"""
	frappe.only_for("System Manager")
	if not is_v2_site():
		frappe.throw(_("Only a Frappe Cloud trial can send feedback to Frappe."), frappe.PermissionError)
	queue_feedback(reasons or [], note or "", contact_requested)


def get_permitted_doctypes(ptype: str) -> list[str]:
	perms = [perm for perm in get_valid_perms() if perm.parent and not perm.permlevel]
	return sorted({perm.parent for perm in perms if perm.get(ptype)})


def get_booking_hosts(users: list[str]) -> list[str]:
	"""For people setting up a booking page: the CRM users among `users`."""
	frappe.has_permission("CRM Booking Page", "write", throw=True)
	from crm.fcrm.doctype.crm_booking_page.crm_booking_page import crm_users

	users = (users or [])[:MAX_HOSTS_TO_CHECK]
	allowed = crm_users(users)
	return [u for u in users if u in allowed]


def get_hosts_without_google(users: list[str]) -> list[str]:
	calendars = frappe.get_all(
		"Google Calendar",
		filters={"user": ["in", users or [""]], "enable": 1, "push_to_google_calendar": 1},
		fields=["name", "user"],
	)
	# Google's callback saves the token on the record itself, so ask the document
	connected = {
		c.user
		for c in calendars
		if frappe.get_doc("Google Calendar", c.name).get_password("refresh_token", raise_exception=False)
	}
	return [u for u in users if u not in connected]
