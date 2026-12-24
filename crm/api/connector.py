from urllib.parse import urlencode, urlsplit

import frappe
from frappe import _

GATEWAY_URL = "https://mcp.bom.frappe.cloud"
CLIENT_ID = "mcp-gateway"
# The gateway keeps a sign in open for 30 minutes.
PENDING_TTL = 1800


@frappe.whitelist(methods=["GET"])
def return_to_connector(return_to: str):
	"""Send a user who signed in from an AI app back to the gateway, with this site's address."""
	if not gateway_enabled() or not is_gateway(return_to):
		frappe.throw(_("This app cannot connect to your CRM."), frappe.PermissionError)

	from crm.www.crm import will_see_guided_setup

	site = frappe.local.request.host
	location = f"{return_to}{'&' if '?' in return_to else '?'}{urlencode({'site': site})}"
	if will_see_guided_setup():
		# A new site finishes its guided setup first, which then sends the user on.
		frappe.cache.set_value(pending_key(), location, expires_in_sec=PENDING_TTL)
		location = "/crm/setup"
	redirect(location)


@frappe.whitelist(methods=["GET"])
def continue_to_connector():
	"""After the guided setup, back to the AI app the user signed in from, else to the CRM."""
	location = frappe.cache.get_value(pending_key()) or "/crm"
	frappe.cache.delete_value(pending_key())
	redirect(location)


def has_pending_return() -> bool:
	return bool(frappe.cache.get_value(pending_key()))


def pending_key() -> str:
	return f"crm_connector_return:{frappe.session.user}"


def redirect(location: str):
	frappe.local.response["type"] = "redirect"
	frappe.local.response["location"] = location


def gateway_url() -> str:
	"""The MCP gateway for ChatGPT and Claude. `mcp_gateway_url` in site config points a test site elsewhere."""
	return (frappe.conf.get("mcp_gateway_url") or GATEWAY_URL).rstrip("/")


def gateway_enabled() -> bool:
	"""`disable_mcp_gateway` in site config turns the gateway off for sites that must not connect to it."""
	return not frappe.conf.get("disable_mcp_gateway")


def is_gateway(url: str) -> bool:
	parts, gateway = urlsplit(url), urlsplit(gateway_url())
	return (parts.scheme, parts.netloc) == (gateway.scheme, gateway.netloc)


def ensure_gateway_client():
	"""The public OAuth client the gateway signs users in with. Its only redirect is the gateway,
	so no other app can receive its codes. It skips the site's consent screen: the person already
	allowed the AI app on the gateway's own page."""
	if not gateway_enabled():
		remove_gateway_client()
		return

	redirect_uri = f"{gateway_url()}/site/callback"
	values = {
		"app_name": "ChatGPT and Claude",
		"redirect_uris": redirect_uri,
		"default_redirect_uri": redirect_uri,
		"grant_type": "Authorization Code",
		"response_type": "Code",
		"token_endpoint_auth_method": "None",
		"scopes": "all",
		"skip_authorization": 1,
	}
	current = frappe.db.get_value("OAuth Client", CLIENT_ID, list(values), as_dict=True)
	if current and all(current[key] == value for key, value in values.items()):
		return
	if current:
		frappe.get_doc("OAuth Client", CLIENT_ID).update(values).save(ignore_permissions=True)
	else:
		frappe.get_doc({"doctype": "OAuth Client", **values}).insert(
			ignore_permissions=True, set_name=CLIENT_ID
		)


def remove_gateway_client():
	"""Delete the client with its tokens and codes, so connected AI apps lose access too."""
	if not frappe.db.exists("OAuth Client", CLIENT_ID):
		return
	frappe.db.delete("OAuth Bearer Token", {"client": CLIENT_ID})
	frappe.db.delete("OAuth Authorization Code", {"client": CLIENT_ID})
	frappe.delete_doc("OAuth Client", CLIENT_ID, ignore_permissions=True)
