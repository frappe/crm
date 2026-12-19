import frappe

from crm.api.availability import get_user_categories

CRM_DOCTYPES = ("CRM Lead", "CRM Deal")
USER_POOL_FIELDS = {
	"Round Robin": "users",
	"Load Balancing": "users",
	"Weighted Distribution": "weighted_users",
}


class CRMAssignmentRule:
	"""Assign leads and deals to Active users first, then Away, then anyone in the rule."""

	def on_update(self):
		if parent := getattr(super(), "on_update", None):
			parent()
		# emptied and turned off: a pending invitee must not turn it back on when they accept.
		# Setup's own save points its picks at the rule again after this.
		before = self.get_doc_before_save()
		was_waiting = before and before.disabled and not before.users
		if self.disabled and not self.users and not was_waiting:
			drop_invitee_picks(self.name)

	def on_trash(self):
		# pending invitees picked for this rule (CRM setup) must not block deleting it
		drop_invitee_picks(self.name)

	def get_user(self, doc):
		fieldname = USER_POOL_FIELDS.get(self.rule)
		if self.document_type not in CRM_DOCTYPES or not fieldname:
			return super().get_user(doc)

		pool = getattr(self, fieldname)
		categories = get_user_categories([row.user for row in pool if row.user])
		active = [row for row in pool if categories.get(row.user) == "Active"]
		reachable = [row for row in pool if categories.get(row.user) in ("Active", "Away")]

		setattr(self, fieldname, active or reachable or pool)
		try:
			return super().get_user(doc)
		finally:
			setattr(self, fieldname, pool)


def drop_invitee_picks(rule: str):
	frappe.db.set_value(
		"CRM Invitation", {"lead_owner_rule": rule}, "lead_owner_rule", None, update_modified=False
	)
