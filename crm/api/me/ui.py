import frappe
from frappe import _
from frappe.auth import LoginAttemptTracker
from frappe.rate_limiter import rate_limit
from frappe.utils import cint
from frappe.utils.password import check_password, update_password


@frappe.whitelist(methods=["POST"])
@rate_limit(limit=5, seconds=300)  # 5 attempts per 5 minutes per IP
def change_password(old_password: str, new_password: str) -> str:
	"""Change the current user's password; returns a success message.

	Failed attempts count towards Frappe's login lockout, and the endpoint is rate limited.
	Other sessions of the user end when System Settings "logout_on_password_reset" is on.
	old_password: the current password.
	new_password: the new password; it must differ and pass the password policy.
	"""
	user = frappe.session.user
	if user == "Guest":
		frappe.throw(_("You must be logged in to change your password"), frappe.AuthenticationError)

	tracker = LoginAttemptTracker(user)
	if not tracker.is_user_allowed():
		frappe.throw(_("Too many failed attempts. Please try again after some time."))

	if old_password == new_password:
		frappe.throw(
			_("New password cannot be the same as current password. Please choose a different password.")
		)

	try:
		check_password(user, old_password)
	except frappe.AuthenticationError:
		tracker.add_failure_attempt()
		frappe.throw(_("Incorrect current password. Please try again."))
	else:
		tracker.add_success_attempt()

	validate_password_strength(new_password)
	# the current session stays logged in; others end when System Settings ask for it
	logout_others = cint(frappe.get_system_settings("logout_on_password_reset"))
	update_password(user=user, pwd=new_password, logout_all_sessions=logout_others)
	return _("Password Updated Successfully")


def validate_password_strength(password: str):
	from frappe.core.doctype.user.user import test_password_strength

	# empty when the password policy is disabled
	result = test_password_strength(password)
	if not result:
		return

	feedback = result.get("feedback", {})
	if not feedback.get("password_policy_validation_passed", False):
		suggestions = feedback.get("suggestions", [])
		frappe.throw(_("Password is too weak. {0}").format(" ".join(suggestions) if suggestions else ""))
