"""Make a choice list's records match the rows the user edited."""

from typing import TYPE_CHECKING

import frappe
from frappe import _
from frappe.model.rename_doc import rename_doc

from crm.api.setup import stage_references

if TYPE_CHECKING:
	from crm.api.setup.choice_lists import ChoiceList


class ChoiceListUpdate:
	"""Make the list's open rows match `rows`, in order.

	A row with `name` keeps that record and renames it to `label`. A new row is inserted. An open
	record left out is removed. In an ordered list its records move to the nearest kept row before
	it, or to the new first row, so a record never moves forward; the move is one bulk update, so no
	record hooks run and no status change is logged. The first row becomes Open and the others
	Ongoing (On Hold stays); rows of the closed types stay as they are, after the open rows. In a
	list with no order, a row still in use cannot be removed. Fixed rows stay as they are.
	"""

	def __init__(self, config: "ChoiceList", rows: list[dict]):
		self.config = config
		fields = ["name", "type", "color", *self.extra_fields] if config.ordered else ["name"]
		order = "position asc" if config.ordered else "creation asc"
		self.existing = frappe.get_all(config.doctype, fields=fields, order_by=order)
		closed = config.closed_types
		self.open = [row for row in self.existing if row.get("type") not in closed]
		# the piece reads at most this many rows: any past it would be removed unseen
		if len(self.open) > config.max_rows:
			frappe.throw(_("This list has more than {0} rows").format(config.max_rows))
		self.closed = [row for row in self.existing if row.get("type") in closed]
		self.rows = self.get_clean_rows(rows)
		kept = {row["name"] for row in self.rows if row["name"]}
		self.removed = [row.name for row in self.open if row.name not in kept]
		self.renamed = {
			row["name"]: row["label"] for row in self.rows if row["name"] and row["name"] != row["label"]
		}
		self.check_fixed()
		self.moved = []

	extra_fields: tuple[str, ...] = ()

	def get_clean_rows(self, rows: list[dict]) -> list[dict]:
		if not rows:
			frappe.throw(_("Add at least one {0}").format(_(self.config.noun)))
		if len(rows) > self.config.max_rows:
			frappe.throw(_("A list can have at most {0} rows").format(self.config.max_rows))
		clean = [self.get_clean_row(row) for row in rows]
		self.check_unique([row["label"] for row in clean] + [row.name for row in self.closed])
		self.check_unique([row["name"] for row in clean if row["name"]])
		# a new row named like an open record that no other row keeps takes that record back
		free = {row.name.lower(): row.name for row in self.open}
		for row in clean:
			free.pop((row["name"] or "").lower(), None)
		for row in clean:
			row["name"] = row["name"] or free.pop(row["label"].lower(), None)
		return clean

	def get_clean_row(self, row: dict) -> dict:
		label, name = row.get("label"), row.get("name") or None
		if not isinstance(label, str) or not isinstance(name, str | None):
			frappe.throw(_("A row's name and label must be text"))
		label = label.strip()
		if not label:
			frappe.throw(_("Give every {0} a name").format(_(self.config.noun)))
		if name and name not in {entry.name for entry in self.open}:
			frappe.throw(_("{0} is not an open {1}").format(frappe.bold(name), _(self.config.noun)))
		return {"name": name, "label": label}

	def check_unique(self, names: list[str]):
		seen = set()
		for name in names:
			if name.lower() in seen and self.config.closed_types:
				frappe.throw(_("{0} is used twice, or is a closed status").format(frappe.bold(name)))
			if name.lower() in seen:
				frappe.throw(_("{0} is used twice").format(frappe.bold(name)))
			seen.add(name.lower())

	def check_fixed(self):
		for name in self.config.fixed:
			if name in self.removed or name in self.renamed:
				frappe.throw(
					_("{0} stays as it is: {1}").format(frappe.bold(name), self.config.get_fixed_reason(name))
				)

	def apply(self) -> list[dict]:
		"""Returns the moves: [{status, to, deals}] for deal stages, else [{name, to, records}]."""
		stage_references.check_unused(list(self.renamed) + self.removed, self.config)
		self.remove_rows()
		self.rename_rows()
		self.insert_new_rows()
		if self.config.ordered:
			self.set_order()
		return self.moved

	def remove_rows(self):
		start = None
		for name in self.removed:
			count = self.count_records(name)
			if count and not self.config.ordered:
				frappe.throw(
					_("{0} is used by {1} records. Rename it instead.").format(frappe.bold(name), count),
					title=_("In use"),
				)
			if count:
				target = self.get_kept_row_before(name)
				if not target:
					start = start or self.get_start_row()
					target = start
				self.move_records(name, target)
				self.moved.append(self.get_move(name, self.get_label(target), count))
			stage_references.drop_kanban_column(name, self.config)
			frappe.delete_doc(self.config.doctype, name, ignore_permissions=True)

	def count_records(self, name: str) -> int:
		return sum(frappe.db.count(doctype, {self.config.field: name}) for doctype in self.config.records)

	def move_records(self, name: str, target: str):
		for doctype in self.config.records:
			Record = frappe.qb.DocType(doctype)
			field = Record[self.config.field]
			frappe.qb.update(Record).set(field, target).where(field == name).run()

	def get_move(self, name: str, to: str, count: int) -> dict:
		return {"name": name, "to": to, "records": count}

	def get_kept_row_before(self, name: str) -> str | None:
		order = [entry.name for entry in self.open]
		kept = {row["name"] for row in self.rows if row["name"]}
		before = [entry for entry in order[: order.index(name)] if entry in kept]
		return before[-1] if before else None

	def get_start_row(self) -> str:
		"""Where records go with no kept row before them: the new first row, so a record never moves forward.

		A new first row is inserted now, unless a record still holds its name: then the first kept row.
		"""
		first = self.rows[0]
		if first["name"]:
			return first["name"]
		if not frappe.db.exists(self.config.doctype, first["label"]):
			self.insert_row(first["label"], "Open")
			return first["label"]
		return next(row["name"] for row in self.rows if row["name"])

	def get_label(self, name: str) -> str:
		return next((row["label"] for row in self.rows if row["name"] == name), name)

	def rename_rows(self):
		"""Through a temporary name when the new one is taken, as in a swap or a change of case.

		Renames to free names go first, so each taken name is free by the time its turn comes.
		"""
		current = {row.name.lower() for row in self.open if row.name not in self.removed}
		direct = {old: new for old, new in self.renamed.items() if new.lower() not in current}
		through = {
			self.rename(old, f"{old} {frappe.generate_hash(length=6)}"): new
			for old, new in self.renamed.items()
			if old not in direct
		}
		for old, new in {**direct, **through}.items():
			self.rename(old, new)
		for old, new in self.renamed.items():
			stage_references.rename_kanban_column(old, new, self.config)

	def rename(self, old: str, new: str) -> str:
		return rename_doc(
			self.config.doctype,
			old,
			new,
			force=True,
			ignore_permissions=True,
			show_alert=False,
			rebuild_search=False,
		)

	def insert_new_rows(self):
		for index, row in enumerate(self.rows):
			if not row["name"] and not frappe.db.exists(self.config.doctype, row["label"]):
				self.insert_row(row["label"], "Open" if index == 0 else "Ongoing")

	def insert_row(self, label: str, row_type: str):
		doc = frappe.new_doc(self.config.doctype)
		doc.set(self.config.name_field, label)
		if self.config.ordered:
			doc.type = row_type
			doc.color = self.get_free_color()
		doc.insert(ignore_permissions=True)

	def get_free_color(self) -> str:
		filters = {"type": ("not in", self.config.closed_types), "name": ("not in", self.removed or [""])}
		used = set(frappe.get_all(self.config.doctype, filters, pluck="color"))
		colors = self.config.colors
		return next((color for color in colors if color not in used), colors[0])

	def set_order(self):
		known = {row.name: row for row in self.existing}
		values = self.get_order_values([known.get(row["name"]) for row in self.rows])
		for position, (row, extra) in enumerate(zip(self.rows, values, strict=True), start=1):
			current = known[row["name"]].type if row["name"] else None
			frappe.db.set_value(
				self.config.doctype,
				row["label"],
				{"position": position, "type": get_row_type(position, current), **extra},
				update_modified=False,
			)
		for position, row in enumerate(self.closed, start=len(self.rows) + 1):
			frappe.db.set_value(self.config.doctype, row.name, "position", position, update_modified=False)

	def get_order_values(self, saved: list[dict | None]) -> list[dict]:
		"""More values to set on each row in order; `saved` is each row's record as it was (None when new)."""
		return [{} for _row in saved]


def get_row_type(position: int, current: str | None) -> str:
	"""Only the first row is Open: a new record with no status starts there. On Hold stays."""
	if position == 1:
		return "Open"
	return "On Hold" if current == "On Hold" else "Ongoing"
