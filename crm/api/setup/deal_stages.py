"""The deal stages: the open CRM Deal Statuses in order, before the closed ones (Won, Lost)."""

import frappe
from frappe import _
from frappe.model.rename_doc import rename_doc
from frappe.query_builder.functions import Count

from crm.api.setup import stage_references

MAX_STAGES = 50
CLOSED_TYPES = ("Won", "Lost")
# new stages take the first color no open stage has; Won and Lost keep green and red
STAGE_COLORS = ("gray", "orange", "blue", "yellow", "purple", "cyan", "teal", "violet", "pink", "amber")


def get_deal_stages() -> list[dict]:
	"""Every deal status in order, with how many deals it holds."""
	Status = frappe.qb.DocType("CRM Deal Status")
	Deal = frappe.qb.DocType("CRM Deal")
	deals = (
		frappe.qb.from_(Deal)
		.select(Deal.status, Count("*").as_("deals"))
		.groupby(Deal.status)
		.run(as_dict=True)
	)
	counts = {row.status: row.deals for row in deals}
	statuses = (
		frappe.qb.from_(Status)
		.select(Status.name, Status.type, Status.color)
		.orderby(Status.position)
		.limit(MAX_STAGES + len(CLOSED_TYPES))
		.run(as_dict=True)
	)
	return [{**status, "deals": counts.get(status.name, 0)} for status in statuses]


def get_currency() -> str | None:
	return frappe.db.get_single_value("FCRM Settings", "currency") or None


class DealStagesUpdate:
	"""Make the open deal statuses match `stages`, in order.

	A stage with `name` keeps that status and renames it to `label`. A new stage is inserted.
	An open status left out is removed: its deals move to the nearest kept stage before it, or to
	the new first stage, so a deal never moves forward. The move is one bulk update, so no deal hooks run and no status change is
	logged. The first stage becomes Open and the others Ongoing (On Hold stays), as a new deal
	with no status starts in the Open one. Won and Lost stay as they are, after the open stages.
	"""

	def __init__(self, stages: list[dict]):
		self.existing = frappe.get_all(
			"CRM Deal Status", fields=["name", "type", "probability", "color"], order_by="position asc"
		)
		self.open = [status for status in self.existing if status.type not in CLOSED_TYPES]
		# the piece reads at most this many statuses: any past it would be removed unseen
		if len(self.existing) > MAX_STAGES + len(CLOSED_TYPES):
			frappe.throw(_("This pipeline has more than {0} deal stages").format(MAX_STAGES))
		self.closed = [status for status in self.existing if status.type in CLOSED_TYPES]
		self.stages = self.get_clean_stages(stages)
		kept = {stage["name"] for stage in self.stages if stage["name"]}
		self.removed = [status.name for status in self.open if status.name not in kept]
		self.renamed = {
			stage["name"]: stage["label"]
			for stage in self.stages
			if stage["name"] and stage["name"] != stage["label"]
		}
		self.moved = []

	def get_clean_stages(self, stages: list[dict]) -> list[dict]:
		if not stages:
			frappe.throw(_("Add at least one deal stage"))
		if len(stages) > MAX_STAGES:
			frappe.throw(_("A pipeline can have at most {0} deal stages").format(MAX_STAGES))
		clean = [self.get_clean_stage(stage) for stage in stages]
		self.check_unique([stage["label"] for stage in clean] + [status.name for status in self.closed])
		self.check_unique([stage["name"] for stage in clean if stage["name"]])
		# a new stage named like an open status that no other stage keeps takes that status back
		free = {status.name.lower(): status.name for status in self.open}
		for stage in clean:
			free.pop((stage["name"] or "").lower(), None)
		for stage in clean:
			stage["name"] = stage["name"] or free.pop(stage["label"].lower(), None)
		return clean

	def get_clean_stage(self, stage: dict) -> dict:
		label, name = stage.get("label"), stage.get("name") or None
		if not isinstance(label, str) or not isinstance(name, str | None):
			frappe.throw(_("A deal stage's name and label must be text"))
		label = label.strip()
		if not label:
			frappe.throw(_("Give every deal stage a name"))
		if name and name not in {status.name for status in self.open}:
			frappe.throw(_("{0} is not an open deal status").format(frappe.bold(name)))
		return {"name": name, "label": label}

	def check_unique(self, names: list[str]):
		seen = set()
		for name in names:
			if name.lower() in seen:
				frappe.throw(_("{0} is used twice, or is a closed status").format(frappe.bold(name)))
			seen.add(name.lower())

	def apply(self) -> list[dict]:
		"""Returns the moves: [{status, to, deals}]."""
		stage_references.check_unused(list(self.renamed) + self.removed)
		self.remove_statuses()
		self.rename_statuses()
		self.insert_new_stages()
		self.set_order()
		return self.moved

	def remove_statuses(self):
		start = None
		for status in self.removed:
			target = self.get_kept_stage_before(status)
			if not target:
				start = start or self.get_start_stage()
				target = start
			deals = frappe.db.count("CRM Deal", {"status": status})
			if deals:
				Deal = frappe.qb.DocType("CRM Deal")
				frappe.qb.update(Deal).set(Deal.status, target).where(Deal.status == status).run()
				self.moved.append({"status": status, "to": self.get_label(target), "deals": deals})
			stage_references.drop_kanban_column(status)
			frappe.delete_doc("CRM Deal Status", status, ignore_permissions=True)

	def get_kept_stage_before(self, status: str) -> str | None:
		order = [entry.name for entry in self.open]
		kept = {stage["name"] for stage in self.stages if stage["name"]}
		before = [name for name in order[: order.index(status)] if name in kept]
		return before[-1] if before else None

	def get_start_stage(self) -> str:
		"""Where deals go with no kept stage before them: the new first stage, so a deal never moves forward.

		A new first stage is inserted now, unless a status still holds its name: then the first kept stage.
		"""
		first = self.stages[0]
		if first["name"]:
			return first["name"]
		if not frappe.db.exists("CRM Deal Status", first["label"]):
			self.insert_stage(first["label"], "Open")
			return first["label"]
		return next(stage["name"] for stage in self.stages if stage["name"])

	def get_label(self, name: str) -> str:
		return next((stage["label"] for stage in self.stages if stage["name"] == name), name)

	def rename_statuses(self):
		"""Through a temporary name when the new one is taken, as in a swap or a change of case.

		Renames to free names go first, so each taken name is free by the time its turn comes.
		"""
		current = {status.name.lower() for status in self.open if status.name not in self.removed}
		direct = {old: new for old, new in self.renamed.items() if new.lower() not in current}
		through = {
			self.rename(old, f"{old} {frappe.generate_hash(length=6)}"): new
			for old, new in self.renamed.items()
			if old not in direct
		}
		for old, new in {**direct, **through}.items():
			self.rename(old, new)
		for old, new in self.renamed.items():
			stage_references.rename_kanban_column(old, new)

	def rename(self, old: str, new: str) -> str:
		return rename_doc(
			"CRM Deal Status",
			old,
			new,
			force=True,
			ignore_permissions=True,
			show_alert=False,
			rebuild_search=False,
		)

	def insert_new_stages(self):
		for index, stage in enumerate(self.stages):
			if not stage["name"] and not frappe.db.exists("CRM Deal Status", stage["label"]):
				self.insert_stage(stage["label"], "Open" if index == 0 else "Ongoing")

	def insert_stage(self, label: str, status_type: str):
		status = frappe.new_doc("CRM Deal Status")
		status.deal_status = label
		status.type = status_type
		status.color = self.get_free_color()
		status.insert(ignore_permissions=True)

	def get_free_color(self) -> str:
		filters = {"type": ("not in", CLOSED_TYPES), "name": ("not in", self.removed or [""])}
		used = set(frappe.get_all("CRM Deal Status", filters, pluck="color"))
		return next((color for color in STAGE_COLORS if color not in used), STAGE_COLORS[0])

	def set_order(self):
		known = {status.name: status for status in self.existing}
		probabilities = get_probabilities(
			[known[stage["name"]].probability if stage["name"] else None for stage in self.stages]
		)
		for position, (stage, probability) in enumerate(
			zip(self.stages, probabilities, strict=True), start=1
		):
			current = known[stage["name"]].type if stage["name"] else None
			frappe.db.set_value(
				"CRM Deal Status",
				stage["label"],
				{"position": position, "probability": probability, "type": get_stage_type(position, current)},
				update_modified=False,
			)
		for position, status in enumerate(self.closed, start=len(self.stages) + 1):
			frappe.db.set_value("CRM Deal Status", status.name, "position", position, update_modified=False)


def get_stage_type(position: int, current: str | None) -> str:
	"""Only the first stage is Open: a new deal with no status starts there. On Hold stays."""
	if position == 1:
		return "Open"
	return "On Hold" if current == "On Hold" else "Ongoing"


def get_probabilities(known: list[float | None]) -> list[float]:
	"""Stages that had a probability keep it; a new one sits evenly between its neighbours."""
	result = list(known)
	index = 0
	while index < len(result):
		if result[index] is not None:
			index += 1
			continue
		end = index
		while end < len(result) and result[end] is None:
			end += 1
		low = result[index - 1] if index else 0
		high = result[end] if end < len(result) else 100
		for step, at in enumerate(range(index, end), start=1):
			result[at] = round(low + (high - low) * step / (end - index + 1))
		index = end
	return result


def set_currency(currency: str) -> None:
	"""The currency is set once: deals keep their amounts in it."""
	saved = get_currency()
	if saved == currency:
		return
	if saved:
		frappe.throw(_("The currency is already {0} and cannot be changed").format(frappe.bold(saved)))
	if not frappe.db.exists("Currency", currency):
		frappe.throw(_("Currency {0} not found").format(frappe.bold(currency)))
	frappe.db.set_single_value("FCRM Settings", "currency", currency)
