import frappe
from frappe import _
from frappe.utils import get_datetime, now_datetime

from crm.api.inbox.writers import CLEARED, ITEM, set_items

MAX_ITEMS = 100


class ItemAction:
	"""A Done, Snooze or read change on items the session user may act on.

	Their own items, and Unassigned items on a record they can read. A teammate's items are
	read-only: the teammate decides when they are done. Snooze and read state belong to one person,
	so an Unassigned item takes only Done, which clears it for everyone.
	"""

	def __init__(self, names: list[str], allow_unassigned: bool = False):
		if not names or len(names) > MAX_ITEMS:
			frappe.throw(_("Pass between 1 and {0} items").format(MAX_ITEMS))
		self.items = frappe.get_all(
			ITEM,
			filters={"name": ("in", names)},
			fields=["name", "user", "reference_doctype", "reference_name", "status"],
		)
		missing = set(names) - {item.name for item in self.items}
		if missing:
			raise frappe.DoesNotExistError(_("Inbox items not found: {0}").format(", ".join(sorted(missing))))
		for item in self.items:
			self.check_permission(item, allow_unassigned)

	def check_permission(self, item, allow_unassigned: bool):
		if item.user == frappe.session.user:
			return
		if not item.user and allow_unassigned and item.reference_name:
			if frappe.has_permission(item.reference_doctype, "read", item.reference_name):
				return
		raise frappe.PermissionError(_("You cannot change Inbox item {0}").format(item.name))

	def set(self, values: dict):
		set_items(self.items, values)


def mark_done(names: list[str]):
	ItemAction(names, allow_unassigned=True).set(CLEARED)


def snooze(names: list[str], until: str | None, until_reply: bool):
	if bool(until) == bool(until_reply):
		frappe.throw(_("Snooze needs either a time or until_reply, not both"))
	snoozed_until = get_datetime(until) if until else None
	if snoozed_until and snoozed_until <= now_datetime():
		frappe.throw(_("Snooze until a time in the future"))
	action = ItemAction(names)
	refuse_done(action.items, _("Done Inbox items cannot be snoozed: {0}"))
	values = {"status": "Snoozed", "snoozed_until": snoozed_until, "until_reply": int(bool(until_reply))}
	# an item marked Done in the meantime stays Done
	set_items(action.items, values, status=("in", ("Open", "Snoozed")))


def refuse_done(items: list, message: str):
	done = [item.name for item in items if item.status == "Done"]
	if done:
		frappe.throw(message.format(", ".join(done)))


def unsnooze(names: list[str]):
	action = ItemAction(names)
	refuse_done(action.items, _("Inbox items are not snoozed: {0}"))
	# an item a reply already reopened, or a Done in the meantime, stays as it is
	snoozed = [item for item in action.items if item.status == "Snoozed"]
	set_items(snoozed, {"status": "Open", "snoozed_until": None, "until_reply": 0}, status="Snoozed")


def set_read(names: list[str], is_read: bool):
	ItemAction(names).set({"is_read": int(is_read)})
