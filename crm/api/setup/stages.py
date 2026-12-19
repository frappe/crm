import frappe

from crm.api.setup import deal_stages


@frappe.whitelist(methods=["POST"])
def save_deal_stages(stages: list[dict], currency: str | None = None) -> dict:
	"""Save the deal stages in order, and the currency while it is not set.

	Returns deal_stages (name, type, color, deals; Won and Lost last), currency and moved
	([{status, to, deals}]: the deals of each removed stage and the stage they moved to).
	A removed stage's deals move to the nearest kept stage before it (with none before it, to the
	new first stage), in one bulk update: no deal hooks run and no status change is logged. A stage named in a filter, condition or script
	cannot be renamed or removed. Needs System Manager.
	stages: at most 50 open stages in order, as {name, label}; name is the CRM Deal Status it
	keeps (renamed to label), left out for a new stage. Won and Lost are not in it.
	currency: a Currency for deal amounts; set once, it cannot change.
	"""
	frappe.only_for("System Manager")
	if currency:
		deal_stages.set_currency(currency)
	moved = deal_stages.DealStagesUpdate(stages).apply()
	return {
		"deal_stages": deal_stages.get_deal_stages(),
		"currency": deal_stages.get_currency(),
		"moved": moved,
	}
