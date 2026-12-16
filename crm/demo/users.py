from datetime import datetime, timedelta

import frappe
from frappe.query_builder import DocType
from frappe.utils import get_user_by_email

from crm.api.dashboard.digest import OPT_OUT_KEY as DIGEST_OPT_OUT_KEY

DEMO_USERS = [
	{
		"email": "sarah.demo@example.com",
		"first_name": "Sarah",
		"last_name": "Connor",
		"mobile_no": "+1 555 100 0002",
		"roles": ["Sales Manager", "Sales User"],
		"avatar": "/assets/crm/images/demo/sarah-connor.png",
		"availability": "Away",
	},
	{
		"email": "john.demo@example.com",
		"first_name": "John",
		"last_name": "Parker",
		"mobile_no": "+1 555 100 0003",
		"roles": ["Sales User"],
		"avatar": "/assets/crm/images/demo/john-parker.png",
		"availability": "Active",
	},
	{
		"email": "emily.demo@example.com",
		"first_name": "Emily",
		"last_name": "Chen",
		"mobile_no": "+1 555 100 0004",
		"roles": ["Sales User"],
		"avatar": "/assets/crm/images/demo/emily-chen.png",
		"availability": "Unavailable",
	},
]

DEMO_USER_EMAILS = [u["email"] for u in DEMO_USERS]


def demo_user_ids():
	"""{email: user ID} of the demo users that exist."""
	return {email: user for email in DEMO_USER_EMAILS if (user := get_user_by_email(email))}


def create_demo_users():
	for user_data in DEMO_USERS:
		if not get_user_by_email(user_data["email"]):
			frappe.get_doc(
				{
					"doctype": "User",
					"email": user_data["email"],
					"first_name": user_data["first_name"],
					"last_name": user_data["last_name"],
					"send_welcome_email": 0,
					"user_type": "System User",
					"mobile_no": user_data["mobile_no"],
					"user_image": user_data["avatar"],
					"roles": [{"role": r} for r in user_data["roles"]],
					# a mix of statuses so the availability dots show up in the demo
					"crm_availability": user_data["availability"]
					if frappe.db.exists("CRM Availability Status", user_data["availability"])
					else None,
				}
			).insert(ignore_permissions=True)

	user_ids = demo_user_ids()
	# demo users have fake addresses; seeding assigns records to them, which would email them
	for user in user_ids.values():
		frappe.db.set_value("Notification Settings", user, "enable_email_notifications", 0)

	# Backdate auto-created contacts and set their image
	_ts = datetime.now() - timedelta(days=70)
	_avatar_by_user = {user_ids[u["email"]]: u["avatar"] for u in DEMO_USERS if u["email"] in user_ids}
	contact_names = frappe.get_all(
		"Contact", filters={"user": ["in", list(user_ids.values())]}, fields=["name", "user"]
	)
	for row in contact_names:
		frappe.db.set_value(
			"Contact",
			row.name,
			{"image": _avatar_by_user.get(row.user, ""), "creation": _ts, "modified": _ts},
			update_modified=False,
		)

	# demo users have fake addresses and tasks due, so the digest would bounce daily
	for user in user_ids.values():
		frappe.defaults.set_user_default(DIGEST_OPT_OUT_KEY, "0", user)

	return list(user_ids.values())


def delete_demo_users(demo_user_emails):
	demo_users = [user for email in demo_user_emails if (user := get_user_by_email(email))]
	# delete notifications first — they link to users and block deletion
	Notification = DocType("CRM Notification")
	frappe.qb.from_(Notification).delete().where(
		(Notification.from_user.isin(demo_users)) | (Notification.to_user.isin(demo_users))
	).run()

	# collect contact names before deleting users — User.on_trash NULLs contact.user
	contact_names = frappe.get_all("Contact", filters={"user": ["in", demo_users]}, pluck="name")

	for user in demo_users:
		frappe.delete_doc("User", user, ignore_permissions=True, force=True)

	if contact_names:
		for child_doctype in ("Contact Email", "Contact Phone", "Dynamic Link"):
			Child = DocType(child_doctype)
			frappe.qb.from_(Child).delete().where(Child.parent.isin(contact_names)).run()
		Contact = DocType("Contact")
		frappe.qb.from_(Contact).delete().where(Contact.name.isin(contact_names)).run()
