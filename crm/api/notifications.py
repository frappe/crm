import frappe
from frappe.query_builder import Order


@frappe.whitelist()
def get_notifications():
	user = frappe.session.user
	if not user or user == "Guest":
		return []

	Notification = frappe.qb.DocType("CRM Notification")
	query = (
		frappe.qb.from_(Notification)
		.select("*")
		.where(Notification.to_user == user)
		.orderby("creation", order=Order.desc)
	)
	notifications = query.run(as_dict=True)

	user_names = {}
	_notifications = []
	for notification in notifications:
		from_user = notification.from_user
		if from_user and from_user not in user_names:
			user_names[from_user] = frappe.get_value("User", from_user, "full_name") or from_user

		_notifications.append(
			{
				"name": notification.name,
				"creation": notification.creation,
				"from_user": {
					"name": notification.from_user,
					"full_name": user_names.get(notification.from_user) or notification.from_user,
				},
				"type": notification.type,
				"to_user": notification.to_user,
				"read": bool(notification.read),
				"hash": get_hash(notification),
				"notification_text": notification.notification_text,
				"notification_type_doctype": notification.notification_type_doctype,
				"notification_type_doc": notification.notification_type_doc,
				"comment": notification.comment,
				"reference_doctype": (
					"deal" if notification.reference_doctype == "CRM Deal"
					else ("contact" if notification.reference_doctype == "Contact"
						else ("booking" if notification.reference_doctype == "Website Booking" else "lead"))
				),
				"reference_name": notification.reference_name,
				"route_name": (
					"Deal" if notification.reference_doctype == "CRM Deal"
					else ("Contact" if notification.reference_doctype == "Contact"
						else ("BookingDetail" if notification.reference_doctype == "Website Booking" else "Lead"))
				),
			}
		)

	return _notifications


@frappe.whitelist()
def mark_as_read(doc: str | None = None, notification_name: str | None = None):
	user = frappe.session.user
	if not user or user == "Guest":
		frappe.throw(frappe._("Not permitted"), frappe.PermissionError)

	Notification = frappe.qb.DocType("CRM Notification")

	if notification_name:
		(
			frappe.qb.update(Notification)
			.set(Notification.read, 1)
			.where((Notification.name == notification_name) & (Notification.to_user == user))
		).run()
		frappe.publish_realtime("crm_notification", user=user)
		return {"success": True}

	if doc:
		(
			frappe.qb.update(Notification)
			.set(Notification.read, 1)
			.where(
				(Notification.to_user == user)
				& (Notification.read == 0)
				& ((Notification.comment == doc) | (Notification.notification_type_doc == doc))
			)
		).run()
		frappe.publish_realtime("crm_notification", user=user)
		return {"success": True}

	# Mark all unread notifications for current user as read
	(
		frappe.qb.update(Notification)
		.set(Notification.read, 1)
		.where((Notification.to_user == user) & (Notification.read == 0))
	).run()
	frappe.publish_realtime("crm_notification", user=user)
	return {"success": True}


@frappe.whitelist()
def mark_all_as_read():
	return mark_as_read()


@frappe.whitelist()
def get_unread_count():
	user = frappe.session.user
	if not user or user == "Guest":
		return 0
	return frappe.db.count("CRM Notification", {"to_user": user, "read": 0})


def get_hash(notification):
	_hash = ""
	if notification.type == "Mention" and notification.notification_type_doc:
		_hash = "#" + notification.notification_type_doc
		if notification.notification_type_doctype == "FCRM Note":
			_hash = "#notes"

	if notification.type == "WhatsApp":
		_hash = "#whatsapp"

	if notification.type == "Assignment" and notification.notification_type_doctype == "CRM Task":
		_hash = "#tasks"
		if "has been removed by" in (notification.message or ""):
			_hash = ""
	return _hash
