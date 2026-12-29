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


def _copy_removed_rights(sync: MirrorSync):
	"""Taking a right away needs no permission on the linked record."""
	doc, old, mirror = sync.doc, sync.doc.get_doc_before_save(), sync.find_mirror()
	if not old or not mirror:
		return
	rights = _get_rights(mirror.share_doctype)
	removed = [right for right in rights if old.get(right) and not doc.get(right) and mirror.get(right)]
	if not removed:
		return
	mirror.update(dict.fromkeys(removed, 0))
	sync.set_mirror_flags(mirror)
	mirror.save(ignore_permissions=True)


def before_validate(doc, method=None):
	sync = _sync(doc)
	old = doc.get_doc_before_save()
	if old and sync.has_data_updated(old) and sync.sync_active():
		sync.delete_mirror_for(old)


def after_insert(doc, method=None):
	sync = _sync(doc)
	if sync.should_mirror() and _may_mirror(sync):
		sync.create_mirror()


def on_update(doc, method=None):
	sync = _sync(doc)
	if not sync.should_mirror():
		return
	if not _may_mirror(sync):
		_copy_removed_rights(sync)
		return
	old = doc.get_doc_before_save()
	if old and sync.has_data_updated(old):
		sync.create_mirror()
	else:
		sync.sync_state_to_mirror()


def on_trash(doc, method=None):
	sync = _sync(doc)
	if not sync.should_mirror():
		return
	mirror = sync.find_mirror()
	if not mirror:
		return
	sync.set_mirror_flags(mirror)
	mirror.delete(ignore_permissions=True)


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
