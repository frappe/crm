import json
import time

import frappe
from frappe import _
from frappe.utils import cint

from crm.api.generic_pages import get_doctype_slug

RECENT_KEY = "crm_palette_recent"
RECENT_LIMIT = 5
# a command id, a doctype or a record name
TEXT_LENGTH = 140
# a device whose clock runs ahead still sorts with the others, up to a day
CLOCK_SKEW_MS = 24 * 60 * 60 * 1000


class RecentItems:
	"""The records and palette commands a user used last, newest first, kept as a user default.

	An item is a record, `{doctype, name, used_at}`, or a command, `{command, used_at}`: the id of a
	palette row, which the palette matches against its own rows and never runs as a route.
	`used_at` is milliseconds since the epoch, from the device that used it.
	"""

	def __init__(self, user: str | None = None):
		self.user = user or frappe.session.user

	def get(self) -> list[dict]:
		stored = frappe.defaults.get_user_default(RECENT_KEY, self.user)
		items = json.loads(stored) if stored else []
		return items if isinstance(items, list) else []

	def add(self, items: list[dict]) -> list[dict]:
		"""Merges `items` from one device with the stored ones by `used_at`; returns the newest 5."""
		sent = [item for item in (self.clean(item) for item in self.check_list(items)) if item]
		merged = merge(sent, self.get_for_update())
		frappe.defaults.set_user_default(RECENT_KEY, frappe.as_json(merged, indent=None), self.user)
		return merged

	def get_for_update(self) -> list[dict]:
		"""The stored items, their row locked until the request ends, so two devices merge in turn."""
		table = frappe.qb.DocType("DefaultValue")
		rows = (
			frappe.qb.from_(table)
			.where((table.defkey == RECENT_KEY) & (table.parent == self.user))
			.select(table.defvalue)
			.for_update()
			.run()
		)
		items = json.loads(rows[0][0]) if rows and rows[0][0] else []
		return items if isinstance(items, list) else []

	@staticmethod
	def check_list(items) -> list:
		if not isinstance(items, list) or len(items) > RECENT_LIMIT:
			frappe.throw(_("Send at most {0} recent items").format(RECENT_LIMIT), frappe.ValidationError)
		return items

	@staticmethod
	def clean(item) -> dict | None:
		"""The item's known keys, checked; None for a record of a doctype that no longer opens in CRM."""
		if not isinstance(item, dict):
			frappe.throw(_("A recent item must be an object"), frappe.ValidationError)
		used_at = check_time(item.get("used_at"))
		if item.get("command") is not None:
			return {"command": check_text(item["command"], "command"), "used_at": used_at}
		doctype = check_text(item.get("doctype"), "doctype")
		name = check_text(item.get("name"), "name")
		if not get_doctype_slug(doctype):
			return None
		return {"doctype": doctype, "name": name, "used_at": used_at}


def merge(*lists: list[dict]) -> list[dict]:
	"""Newest `used_at` first, each record or command once, 5 in all."""
	items = sorted(
		(item for items in lists for item in items if isinstance(item, dict)),
		key=lambda item: cint(item.get("used_at")),
		reverse=True,
	)
	merged = {}
	for item in items:
		merged.setdefault(item_key(item), item)
	return list(merged.values())[:RECENT_LIMIT]


def item_key(item: dict) -> tuple:
	if item.get("command"):
		return ("command", item["command"])
	return ("record", item.get("doctype"), item.get("name"))


def check_text(value, label: str) -> str:
	if not isinstance(value, str) or not value or len(value) > TEXT_LENGTH or not value.isprintable():
		frappe.throw(
			_("A recent item's {0} must be text of 1 to {1} characters").format(label, TEXT_LENGTH),
			frappe.ValidationError,
		)
	return value


def check_time(value) -> int:
	now = int(time.time() * 1000)
	if isinstance(value, bool) or not isinstance(value, int) or not 0 < value <= now + CLOCK_SKEW_MS:
		frappe.throw(_("A recent item's used_at must be a time in milliseconds"), frappe.ValidationError)
	return value
