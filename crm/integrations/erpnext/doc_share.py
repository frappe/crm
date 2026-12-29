import frappe
from frappe.core.doctype.permission_type.permission_type import get_doctype_ptype_map

from crm.integrations.erpnext.mirror_sync import MIRROR_FLAG, MirrorSync
from crm.integrations.erpnext.utils import should_sync

RIGHTS = ("read", "write", "submit", "share")


def _sync(doc) -> MirrorSync:
	return MirrorSync(
		doc,
		"share_doctype",
		"share_name",
		extra_mirror_flags={"ignore_share_permission": True},
	)


def _may_mirror(sync: MirrorSync) -> bool:
	"""A share grants rights on the linked record too, so the user must be able to share both."""
	if sync.doc.flags.ignore_share_permission:
		return True
	target = sync.get_target()
	return bool(target and _can_grant(sync.doc, *target, frappe.session.user))


def _can_grant(share, doctype: str, name: str, user: str) -> bool:
	"""The same rule as Frappe's own: share permission, and every right that the share gives."""
	rights = {"share", *(right for right in _get_rights(doctype) if share.get(right))}
	return all(frappe.has_permission(doctype, right, doc=name, user=user) for right in rights)


def _get_rights(doctype: str) -> tuple[str, ...]:
	return (*RIGHTS, *get_doctype_ptype_map().get(doctype, []))


def _givers_can_grant(share, doctype: str, name: str) -> bool:
	"""Whoever made the share and whoever changed it last must both be able to give its rights."""
	return all(_can_grant(share, doctype, name, user) for user in {share.owner, share.modified_by})


def _held_rights(share, doctype: str) -> set[str]:
	return {right for right in _get_rights(doctype) if share and share.get(right)}


def _change_mirror(sync: MirrorSync, added=None, removed=None, kept=None):
	"""Change only these rights: the user can have more rights on the linked record, from a share there."""
	mirror = sync.find_mirror()
	if not mirror:
		return
	doctype = mirror.share_doctype
	held = _held_rights(mirror, doctype)
	rights = (held | _held_rights(added, doctype)) - (
		_held_rights(removed, doctype) - _held_rights(kept, doctype)
	)
	if rights == held:
		return
	sync.set_mirror_flags(mirror)
	if not rights:
		mirror.delete(ignore_permissions=True)
		return
	mirror.update({right: int(right in rights) for right in held | rights})
	mirror.save(ignore_permissions=True)


def _copy_share(sync: MirrorSync):
	sync.create_mirror()  # does nothing when there is one
	_change_mirror(sync, added=sync.doc)


def _is_moved(sync: MirrorSync, old) -> bool:
	"""Whether the share is now for another record or another user."""
	doc = sync.doc
	return sync.has_data_updated(old) or (doc.user, bool(doc.everyone)) != (old.user, bool(old.everyone))


def before_validate(doc, method=None):
	sync = _sync(doc)
	old = doc.get_doc_before_save()
	if old and _is_moved(sync, old) and sync.sync_active():
		_change_mirror(_sync(old), removed=old)


def after_insert(doc, method=None):
	sync = _sync(doc)
	if sync.should_mirror() and _may_mirror(sync):
		_copy_share(sync)


def on_update(doc, method=None):
	sync = _sync(doc)
	old = doc.get_doc_before_save()
	if not old or not sync.should_mirror():
		return
	if _may_mirror(sync):
		_copy_share(sync)
	if not _is_moved(sync, old):
		_change_mirror(sync, removed=old, kept=doc)


def on_trash(doc, method=None):
	sync = _sync(doc)
	if sync.should_mirror():
		_change_mirror(sync, removed=doc)


def sync_shared_docs():
	if not should_sync():
		return
	product_shares = frappe.get_list("DocShare", filters={"share_doctype": "CRM Product"}, fields=["*"])
	item_shares = frappe.get_list("DocShare", filters={"share_doctype": "Item"}, fields=["*"])
	existing_product = {(s.user, s.share_name) for s in product_shares}
	existing_item = {(s.user, s.share_name) for s in item_shares}

	for share in item_shares:
		product = frappe.db.get_value("Item", share.share_name, "crm_product_code")
		if not product or (share.user, product) in existing_product:
			continue
		if not _givers_can_grant(share, "CRM Product", product):
			continue
		_mirror_share(share, "CRM Product", product)
		existing_product.add((share.user, product))

	for share in product_shares:
		item = frappe.db.get_value("CRM Product", share.share_name, "erpnext_item_code")
		if not item or (share.user, item) in existing_item:
			continue
		if not _givers_can_grant(share, "Item", item):
			continue
		_mirror_share(share, "Item", item)
		existing_item.add((share.user, item))


def _mirror_share(src, target_doctype, target_value):
	data = dict(src)
	for k in ("name", "owner", "creation", "modified", "modified_by", "idx"):
		data.pop(k, None)
	data.update({"doctype": "DocShare", "share_doctype": target_doctype, "share_name": target_value})
	doc = frappe.get_doc(data)
	doc.flags[MIRROR_FLAG] = True
	doc.flags.ignore_share_permission = True
	doc.insert(ignore_permissions=True)
