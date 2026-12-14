import frappe
from bs4 import BeautifulSoup
from frappe.utils import cstr

from crm.api.discovery import ui_only
from crm.fcrm.doctype.crm_dashboard.home_scope import Team


@frappe.whitelist(methods=["GET"])
@ui_only
@frappe.read_only()
def get_user_signature() -> str | None:
	"""Return the email signature the composer adds under a new email, as HTML.

	The user's own signature, else the default outgoing Email Account's; None when neither is set.
	"""
	user = frappe.session.user
	user_email_signature = frappe.db.get_value("User", user, "email_signature") if user else None
	signature = user_email_signature or frappe.db.get_value(
		"Email Account",
		{"default_outgoing": 1, "add_signature": 1},
		"signature",
	)
	if not signature:
		return None

	soup = BeautifulSoup(signature, "html.parser")
	html_signature = soup.find("div", {"class": "ql-editor read-mode"})
	_signature = None
	if html_signature:
		_signature = html_signature.renderContents()
	content = ""
	if cstr(_signature) or signature:
		content = f'<br><p class="signature">{signature}</p>'
	return content


@frappe.whitelist(methods=["GET"])
@ui_only
@frappe.read_only()
def get_calendar_people() -> list[str]:
	"""Return the users whose calendars the user can open, the user too.

	Their sales team, or all of sales when the user's view is not limited to a team.
	"""
	user = frappe.session.user
	return sorted(set(Team(user).members) | {user})
