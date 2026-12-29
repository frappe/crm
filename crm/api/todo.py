import frappe
from frappe import _

from crm.fcrm.doctype.crm_notification.crm_notification import notify_user


def validate(doc, method):
	"""Require write access when a ToDo starts to assign a CRM lead or deal, or takes another user off it."""
	# assign_to and assignment rules save with ignore_permissions after their own permission check.
	if doc.is_new() or assignment_changed(doc) or removes_another_user(doc):
		check_can_assign(doc)
	before = doc.get_doc_before_save()
	if before and reference_changed(doc) and before.allocated_to != frappe.session.user:
		check_can_assign(before, ignore_permissions=doc.flags.ignore_permissions)


def on_trash(doc, method):
	if doc.status != "Cancelled" and doc.allocated_to != frappe.session.user:
		check_can_assign(doc)


def check_can_assign(doc, ignore_permissions=False):
	if doc.reference_type not in ["CRM Lead", "CRM Deal"] or not doc.reference_name:
		return
	# the record can be gone when its ToDos follow it
	if (
		ignore_permissions
		or doc.flags.ignore_permissions
		or not frappe.db.exists(doc.reference_type, doc.reference_name)
	):
		return
	frappe.get_doc(doc.reference_type, doc.reference_name).check_permission("write")


def reference_changed(doc) -> bool:
	return doc.has_value_changed("reference_type") or doc.has_value_changed("reference_name")


def removes_another_user(doc) -> bool:
	"""Cancelling an assignment takes the user's access and ownership away."""
	return (
		doc.has_value_changed("status")
		and doc.status == "Cancelled"
		and doc.allocated_to != frappe.session.user
	)


def assignment_changed(doc):
	"""An open ToDo gives its assignee access to the record, so each of these edits assigns anew."""
	before = doc.get_doc_before_save()
	if not before:
		return True
	return any(
		(before.get(field) or None) != (doc.get(field) or None)
		for field in ["reference_type", "reference_name", "allocated_to"]
	) or (before.status == "Cancelled" and doc.status != "Cancelled")


def after_insert(doc, method):
	if doc.reference_type in ["CRM Lead", "CRM Deal"] and doc.reference_name and doc.allocated_to:
		fieldname = "lead_owner" if doc.reference_type == "CRM Lead" else "deal_owner"
		# Mirror assign_to: the latest assignment owns the record, overriding any prior owner.
		frappe.db.set_value(
			doc.reference_type, doc.reference_name, fieldname, doc.allocated_to, update_modified=False
		)

	if doc.reference_type in ["CRM Lead", "CRM Deal", "CRM Task"] and doc.reference_name and doc.allocated_to:
		notify_assigned_user(doc)


def on_update(doc, method):
	if (
		doc.has_value_changed("status")
		and doc.status == "Cancelled"
		and doc.reference_type in ["CRM Lead", "CRM Deal", "CRM Task"]
		and doc.reference_name
		and doc.allocated_to
	):
		notify_assigned_user(doc, is_cancelled=True)
		clear_owner_on_unassign(doc)


def clear_owner_on_unassign(doc):
	# Owner concept only exists for Lead/Deal, not Task.
	if doc.reference_type not in ["CRM Lead", "CRM Deal"]:
		return
	fieldname = "lead_owner" if doc.reference_type == "CRM Lead" else "deal_owner"
	# Mirror assign_to: cancelling an assignment clears the owner. Wrinkle (accepted):
	# removing one of several manual co-assignees also clears, since owner is single-valued.
	frappe.db.set_value(doc.reference_type, doc.reference_name, fieldname, None, update_modified=False)


def notify_assigned_user(doc, is_cancelled=False):
	# the notification names the record, so its sender must be able to read it
	if not doc.flags.ignore_permissions and not frappe.has_permission(
		doc.reference_type, "read", doc.reference_name
	):
		return
	_doc = frappe.get_doc(doc.reference_type, doc.reference_name)
	owner = frappe.get_cached_value("User", frappe.session.user, "full_name")
	notification_text = get_notification_text(owner, doc, _doc, is_cancelled)

	message = (
		_("Your assignment on {0} {1} has been removed by {2}").format(
			doc.reference_type, doc.reference_name, owner
		)
		if is_cancelled
		else _("{0} assigned a {1} {2} to you").format(owner, doc.reference_type, doc.reference_name)
	)

	redirect_to_doctype, redirect_to_name = get_redirect_to_doc(doc)

	notify_user(
		{
			"owner": frappe.session.user,
			"assigned_to": doc.allocated_to,
			"notification_type": "Assignment",
			"message": message,
			"notification_text": notification_text,
			"reference_doctype": doc.reference_type,
			"reference_docname": doc.reference_name,
			"redirect_to_doctype": redirect_to_doctype,
			"redirect_to_docname": redirect_to_name,
		}
	)


def get_notification_text(owner, doc, reference_doc, is_cancelled=False):
	name = doc.reference_name
	doctype = doc.reference_type

	if doctype.startswith("CRM "):
		doctype = doctype[4:].lower()

	if doctype in ["lead", "deal"]:
		name = (
			reference_doc.lead_name or name
			if doctype == "lead"
			else reference_doc.organization or reference_doc.lead_name or name
		)

		if is_cancelled:
			return f"""
                <div class="mb-2 leading-5 text-ink-gray-5">
                    <span>{ _('Your assignment on {0} {1} has been removed by {2}').format(
                        doctype,
                        f'<span class="font-medium text-ink-gray-9">{ name }</span>',
                        f'<span class="font-medium text-ink-gray-9">{ owner }</span>'
                    ) }</span>
                </div>
            """

		return f"""
            <div class="mb-2 leading-5 text-ink-gray-5">
                <span class="font-medium text-ink-gray-9">{ owner }</span>
                <span>{ _('assigned a {0} {1} to you').format(
                    doctype,
                    f'<span class="font-medium text-ink-gray-9">{ name }</span>'
                ) }</span>
            </div>
        """

	if doctype == "task":
		if is_cancelled:
			return f"""
                <div class="mb-2 leading-5 text-ink-gray-5">
                    <span>{ _('Your assignment on task {0} has been removed by {1}').format(
                        f'<span class="font-medium text-ink-gray-9">{ reference_doc.title }</span>',
                        f'<span class="font-medium text-ink-gray-9">{ owner }</span>'
                    ) }</span>
                </div>
            """
		return f"""
            <div class="mb-2 leading-5 text-ink-gray-5">
                <span class="font-medium text-ink-gray-9">{ owner }</span>
                <span>{ _('assigned a new task {0} to you').format(
                    f'<span class="font-medium text-ink-gray-9">{ reference_doc.title }</span>'
                ) }</span>
            </div>
        """


def get_redirect_to_doc(doc):
	if doc.reference_type == "CRM Task":
		reference_doc = frappe.get_doc(doc.reference_type, doc.reference_name)
		return reference_doc.reference_doctype, reference_doc.reference_docname

	return doc.reference_type, doc.reference_name
