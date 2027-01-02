"""What the public booking page may show for a rep's link.

Only what the guest's screen needs: never the token, the record, the full email or the
booking's own token, which would let the link holder change the meeting."""

import frappe

from crm.api.booking_invites.booking import invited_record
from crm.api.booking_invites.invites import find_invite, invite_state


def invite_context(page, token: str) -> dict:
	invite = find_invite(token)
	state = invite_state(invite, page.route) if invite else "dead"
	context = {"state": state}
	if state in ("open", "expired"):
		context.update(rep_names(invite.host))
	if state == "open":
		context["guest"] = guest_preview(invited_record(invite))
	return context


def rep_names(user: str) -> dict:
	first_name, full_name = frappe.db.get_value("User", user, ["first_name", "full_name"])
	return {"rep_name": full_name, "rep_first_name": first_name}


def guest_preview(record) -> dict:
	return {
		"first_name": record.first_name or "",
		"last_name": record.last_name or "",
		"email_masked": mask_email(record.email),
	}


def mask_email(email: str | None) -> str:
	local, _, domain = (email or "").strip().lower().partition("@")
	return f"{local[:1]}•••@{domain}" if domain else ""
