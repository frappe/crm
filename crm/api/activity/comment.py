from collections.abc import Iterable

import frappe
from bs4 import BeautifulSoup
from frappe import _

from crm.api.generic_pages import doctype_opens_in_crm
from crm.fcrm.doctype.crm_notification.crm_notification import (
	get_record_title,
	highlight,
	notify_user,
	record_label,
)


def on_update(self, method):
	notify_mentions(self)


def notify_mentions(doc):
	"""Notify each user @mentioned in a comment on a record that opens in CRM, once, when first added.

	`content` must have `HTML` content.
	"""
	content = getattr(doc, "content", None)
	# most comments are Desk's own (Info, Edit, Attachment); skip parsing those
	if not content or "mention" not in content:
		return
	if not doctype_opens_in_crm(doc.reference_doctype):
		return
	before = doc.get_doc_before_save()
	# an edited comment notifies only the people it newly mentions
	already_mentioned = {m.email for m in extract_mentions(before.content)} if before else set()
	mentioned = {m.email for m in extract_mentions(content)} - already_mentioned
	if mentioned:
		# a mention removed and added back later shouldn't notify the same person again
		mentioned -= set(
			frappe.get_all(
				"CRM Notification",
				filters={
					"type": "Mention",
					"notification_type_doctype": "Comment",
					"notification_type_doc": doc.name,
					"to_user": ("in", list(mentioned)),
				},
				pluck="to_user",
			)
		)
	if not mentioned:
		return
	notification_text = get_mention_text(doc)
	for email in mentioned:
		notify_user(
			{
				"owner": doc.owner,
				"assigned_to": email,
				"notification_type": "Mention",
				"message": doc.content,
				"notification_text": notification_text,
				"reference_doctype": "Comment",
				"reference_docname": doc.name,
				"redirect_to_doctype": doc.reference_doctype,
				"redirect_to_docname": doc.reference_name,
			}
		)


def get_mention_text(doc) -> str:
	"""The text "{owner} mentioned you in {doctype} {title}"; the title from `get_record_title`."""
	owner = frappe.get_cached_value("User", doc.owner, "full_name")
	title = get_record_title(doc.reference_doctype, doc.reference_name)
	return f"""
            <div class="mb-2 leading-5 text-ink-gray-5">
                {highlight(owner or doc.owner)}
                <span>{_("mentioned you in {0}").format(record_label(doc.reference_doctype))}</span>
                {highlight(title)}
            </div>
        """


def extract_mentions(html):
	if not html:
		return []
	soup = BeautifulSoup(html, "html.parser")
	mentions = []
	for d in soup.find_all("span", attrs={"data-type": "mention"}):
		mentions.append(frappe._dict(full_name=d.get("data-label"), email=d.get("data-id")))
	return mentions


def add_attachments(name: str, attachments: Iterable[str | dict]) -> None:
	"""Add attachments to the given Comment

	:param name: Comment name
	:param attachments: File names or dicts with keys "fname" and "fcontent"
	"""
	# loop through attachments
	for a in attachments:
		if isinstance(a, str):
			attach = frappe.db.get_value("File", {"name": a}, ["file_url", "is_private"], as_dict=1)
			if not attach:
				frappe.throw(_("File {0} not found").format(a), frappe.DoesNotExistError)
			frappe.has_permission("File", "read", a, throw=True)
			file_args = {
				"file_url": attach.file_url,
				"is_private": attach.is_private,
			}
		elif isinstance(a, dict) and "fcontent" in a and "fname" in a:
			# dict returned by frappe.attach_print()
			file_args = {
				"file_name": a["fname"],
				"content": a["fcontent"],
				"is_private": 1,
			}
		else:
			continue

		file_args.update(
			{
				"attached_to_doctype": "Comment",
				"attached_to_name": name,
				"folder": "Home/Attachments",
			}
		)

		_file = frappe.new_doc("File")
		_file.update(file_args)
		_file.save(ignore_permissions=True)
