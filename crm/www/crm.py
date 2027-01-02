# Copyright (c) 2022, Frappe Technologies Pvt. Ltd. and Contributors
# GNU GPLv3 License. See license.txt

import frappe
from frappe import _, get_installed_apps
from frappe.integrations.frappe_providers.frappecloud_billing import is_fc_site
from frappe.translate import get_messages_for_boot, get_translated_doctypes
from frappe.utils import cint, get_system_timezone
from frappe.utils.telemetry import capture

from crm.api.generic_pages import get_doctype_slugs

no_cache = 1


def get_context():
	from crm.api import check_app_permission
	from crm.api.setup.entry import fall_back_to_guided_setup, should_queue_demo_data

	if not check_app_permission():
		frappe.throw(_("You do not have permission to access Frappe CRM"), frappe.PermissionError)

	redirect_to_set_password()
	fall_back_to_guided_setup()
	if should_queue_demo_data():
		from crm.demo.data import queue_demo_data

		queue_demo_data()

	frappe.db.commit()  # page renders are GET, not auto-committed  # nosemgrep
	context = frappe._dict()
	context.boot = get_boot()
	if frappe.session.user != "Guest":
		capture("active_site", "crm")
	return context


def redirect_to_set_password():
	"""Send users who have no password of their own to the set password page.

	The Frappe Cloud site owner arrives on a session handed over by the
	dashboard and never sets a password, so they cannot get back in once it
	expires. Invited users are already routed here by `accept_invitation`; this
	covers everyone else, on the same page.
	"""
	from frappe.core.doctype.user.user import needs_password_setup

	if not needs_password_setup() or will_see_guided_setup():
		return

	user = frappe.get_doc("User", frappe.session.user)
	link = user._reset_password()

	# this is a GET request, which is rolled back unless a commit is requested
	frappe.local.flags.commit = True

	frappe.local.flags.redirect_location = link

	# 302, not the 301 default: v16+ lets the browser cache a permanent redirect,
	# which would keep sending the user to a spent key long after they set a
	# password. Set on the instance — v15's `Redirect` takes no constructor arg.
	redirect = frappe.Redirect()
	redirect.http_status_code = 302
	raise redirect


def will_see_guided_setup() -> bool:
	"""The guided setup asks for the password itself, so the redirect is skipped."""
	if "System Manager" not in frappe.get_roles():
		return False
	return not frappe.db.get_single_value("FCRM Settings", "setup_completed")


@frappe.whitelist(methods=["POST"], allow_guest=True, rate_limit=None)  # nosemgrep: guest-whitelisted-method
def get_context_for_dev():
	if not frappe.conf.developer_mode:
		frappe.throw(_("This method is only meant for developer mode"))
	return get_boot()


def get_boot():
	from frappe.core.doctype.user.user import needs_password_setup

	from crm.api.connector import has_pending_return
	from crm.api.setup.entry import get_flow_setup_state
	from crm.api.system import get_build_version
	from crm.api.team.users import get_session_user
	from crm.fcrm.sidebar import get_items_for_boot

	flow_setup_eligible, flow_setup_left = get_flow_setup_state()
	return frappe._dict(
		{
			"frappe_version": frappe.__version__,
			"build_version": get_build_version(),
			"default_route": get_default_route(),
			"crm_session_user": get_session_user(),
			"site_name": frappe.local.site,
			"socketio_port": frappe.conf.socketio_port,
			"read_only_mode": frappe.flags.read_only,
			"csrf_token": frappe.sessions.get_csrf_token(),
			"setup_complete": cint(frappe.get_system_settings("setup_complete")),
			"sysdefaults": frappe.defaults.get_defaults(),
			"is_demo_site": frappe.conf.get("is_demo_site"),
			"demo_data_created": frappe.db.get_default("crm_demo_data_created") == "1",
			"is_fc_site": is_fc_site(),
			"needs_password_setup": frappe.session.user != "Guest" and needs_password_setup(),
			"crm_setup_pending": will_see_guided_setup(),
			"flow_setup_eligible": flow_setup_eligible,
			"flow_setup_left": flow_setup_left,
			"connector_return_pending": has_pending_return(),
			"cloud_settings": get_cloud_settings(),
			"translated_doctypes": get_translated_doctypes(),
			"translated_messages": get_messages_for_boot(),
			"timezone": {
				"system": get_system_timezone(),
				"user": frappe.db.get_value("User", frappe.session.user, "time_zone")
				or get_system_timezone(),
			},
			"state_options": get_state_options(),
			"currency_info": get_currency_info(),
			"is_insights_installed": is_insights_installed(),
			"doctype_slugs": get_doctype_slugs() if frappe.session.user != "Guest" else {},
			"crm_sidebar": get_items_for_boot(),
			"page_apps": get_page_apps(),
		}
	)


def get_page_apps() -> dict:
	"""The installed apps whose crm_pages folders count, in installed order, and doctype owners.

	Runs inside ``get_boot``, so it must never raise; see ``get_state_options``. Without it the
	frontend uses CRM's own folder only.
	"""
	if frappe.session.user == "Guest":
		return {}
	try:
		from crm.page_scripts.apps import PageApps

		return PageApps().get_boot()
	except Exception:
		return {}


def get_cloud_settings() -> dict:
	"""Cloud Settings boot context, enabled for System Managers on Frappe Cloud v2 sites."""
	try:
		from frappe.integrations.frappe_providers.cloud_settings import get_boot_context
	except ImportError:
		return {"enabled": False}
	return get_boot_context()


def get_state_options() -> dict[str, list[str]]:
	"""Country -> list of states, so the frontend can render a state dropdown.

	Sourced from India Compliance's own constant when that app is installed, so the
	options stay in sync with the desk. Returns an empty map (state field stays free
	text) on any failure.

	This runs inside ``get_boot``, so it must never raise — a failure here would break
	the whole CRM page load. ``get_installed_apps`` can return `[]` or raise in
	unauthenticated/boot contexts (notably on v15), so the lookup is wrapped defensively.
	"""
	try:
		if "india_compliance" not in get_installed_apps():
			return {}

		from india_compliance.gst_india.constants import INDIAN_STATES

		return {"India": list(INDIAN_STATES)}
	except Exception:
		# Degrade silently to free-text: this runs in boot, so the except branch
		# must not do anything that can itself raise (e.g. logging to a missing dir).
		return {}


def get_currency_info() -> dict[str, dict]:
	"""Currency -> ``{"symbol", "symbol_on_right", "number_format"}`` for every enabled Currency.

	The frontend needs this to format money the way the desk does (``fmt_money``): the symbol
	comes from the Currency record and moves behind the amount when ``symbol_on_right`` is set.
	The Currency's ``number_format`` is only sent when the "Use Number Format from Currency"
	system setting is on, as in the desk. It has to ship with the page boot because
	``formatCurrency`` runs synchronously in render. Currency symbols are not sensitive, so
	the lookup skips permission checks (guests get the boot too).

	This runs inside ``get_boot``, so it must never raise; see ``get_state_options``.
	"""
	try:
		use_number_format = cint(frappe.get_system_settings("use_number_format_from_currency"))
		return {
			row.name: {
				"symbol": row.symbol or "",
				"symbol_on_right": cint(row.symbol_on_right),
				"number_format": (row.number_format or "") if use_number_format else "",
			}
			for row in frappe.get_all(
				"Currency",
				filters={"enabled": 1},
				fields=["name", "symbol", "symbol_on_right", "number_format"],
			)
		}
	except Exception:
		return {}


def is_insights_installed() -> bool:
	"""Runs inside ``get_boot``, so it must never raise; see ``get_state_options``."""
	try:
		return "insights" in get_installed_apps()
	except Exception:
		return False


def get_default_route():
	return "/crm"
